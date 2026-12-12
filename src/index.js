

const DEFAULT_HEADERS = {
    "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/111.0.0.0 Safari/537.36",
    "Content-Type": "application/ssml+xml",
    "X-Microsoft-OutputFormat": "audio-16khz-128kbitrate-mono-mp3",
};

const speechApi = async (ssml, region, ttsHeaders) => {
    const API_URL = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;

    try {
        const response = await fetch(API_URL, {
            method: "POST",
            responseType: "arraybuffer",
            headers: ttsHeaders,
            body: ssml
        });

        if (!response.ok) {
            throw new Error(`Request failed with status ${response.status}`);
        }

        return response.arrayBuffer();
    } catch (error) {
        console.error("Error during API request:", error);
        throw error;
    }
};

const getVoiceLocale = (voice) => /^([a-z]{2,3}-[A-Z]{2})-/u.exec(voice)?.[1] ?? "en-US";

const decodeXmlEntities = (text) =>
    text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, value) => {
        if (value[0] === "#") {
            const codePoint = value[1].toLowerCase() === "x"
                ? Number.parseInt(value.slice(2), 16)
                : Number.parseInt(value.slice(1), 10);
            return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff &&
                (codePoint < 0xd800 || codePoint > 0xdfff)
                ? String.fromCodePoint(codePoint)
                : entity;
        }

        return {
            amp: "&",
            lt: "<",
            gt: ">",
            quot: '"',
            apos: "'",
        }[value.toLowerCase()] ?? entity;
    });

const SUBTITLE_DELAY_MS = 500;

const splitSubtitleText = (text) => {
    const sentences = text
        .replace(/<[^>]*>/g, " ")
        .split(/(?<=[。！？.!?；;\n])/u)
        .map((sentence) => sentence.replace(/\s+/g, " ").trim())
        .filter(Boolean);
    const cues = [];

    for (const sentence of sentences) {
        const characters = Array.from(sentence);
        for (let index = 0; index < characters.length; index += 40) {
            const cue = characters.slice(index, index + 40).join("").trim();
            if (/^[。！？.!?；;，,、：:）)\]}》」』】]+$/u.test(cue) && cues.length > 0) {
                cues[cues.length - 1] += cue;
                continue;
            }
            if (cue) cues.push(cue);
        }
    }

    return cues;
};

const formatSrtTimestamp = (milliseconds) => {
    const hours = Math.floor(milliseconds / 3600000);
    const minutes = Math.floor((milliseconds % 3600000) / 60000);
    const seconds = Math.floor((milliseconds % 60000) / 1000);
    const millis = milliseconds % 1000;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
};

const createSrt = (text, duration) => {
    const cues = splitSubtitleText(decodeXmlEntities(text));
    const totalDuration = Math.round(duration * 1000);
    const totalWeight = cues.reduce((total, cue) => total + Array.from(cue).length, 0);
    let start = 0;

    return cues.map((cue, index) => {
        const end = index === cues.length - 1
            ? totalDuration
            : Math.round(start + totalDuration * Array.from(cue).length / totalWeight);
        const displayStart = start + SUBTITLE_DELAY_MS;
        const displayEnd = end + SUBTITLE_DELAY_MS;
        const entry = `${index + 1}\r\n${formatSrtTimestamp(displayStart)} --> ${formatSrtTimestamp(displayEnd)}\r\n${cue}`;
        start = end;
        return entry;
    }).join("\r\n\r\n");
};

export default {
    async fetch(request, env) {
        const secretKey = env.SECRET_KEY;
        const region = env.REGION
        const ttsHeaders = {
            ...DEFAULT_HEADERS,
            "Ocp-Apim-Subscription-Key": secretKey // 新增属性
        };
        // 解析请求 URL
        const url = new URL(request.url);

        const clientIP = request.headers.get("CF-Connecting-IP")

        if (url.pathname == "/") {
            try {
                const html = await fetch("https://raw.githubusercontent.com/qyzhizi/azure_tts/main/public/index.html");
                
                // 检查响应是否成功
                if (!html.ok) {
                    throw new Error(`HTTP error! Status: ${html.status}`);
                }
            
                const page = await html.text();
                return new Response(page, {
                    headers: {
                        "content-type": "text/html;charset=UTF-8",
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Allow-Credentials": "true",
                        "Access-Control-Allow-Headers": "*",
                        "Access-Control-Allow-Methods": "*",
                        "ip": `Access cloudflare's ip:${clientIP}`
                    },
                });
            } catch (error) {
                console.error("Fetch failed:", error);
                
                // Return a generic error response
                return new Response("Error fetching the  index.html page.", {
                    status: 500,
                    headers: {
                        "content-type": "text/plain;charset=UTF-8",
                        "Access-Control-Allow-Origin": "*",
                    },
                });
            }
        } else if (url.pathname === "/transcribe") {
            if (request.method !== "POST") {
                return new Response("Method not allowed", { status: 405 });
            }
            if (!secretKey) {
                return Response.json({ error: "Speech service key is not configured" }, { status: 500 });
            }

            try {
                let formData;
                try {
                    formData = await request.formData();
                } catch {
                    return Response.json({ error: "Invalid multipart form data" }, { status: 400 });
                }
                const audio = formData.get("audio");
                if (!(audio instanceof File) || audio.size === 0) {
                    return Response.json({ error: "An audio recording is required" }, { status: 400 });
                }

                const speechForm = new FormData();
                speechForm.append("audio", audio, audio.name || "recording.wav");
                speechForm.append("definition", JSON.stringify({ locales: ["zh-CN", "en-US"] }));

                const response = await fetch(
                    `https://${region}.api.cognitive.microsoft.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15`,
                    {
                        method: "POST",
                        headers: { "Ocp-Apim-Subscription-Key": secretKey },
                        body: speechForm,
                    },
                );
                const responseText = await response.text();
                if (!response.ok) {
                    console.error("Speech transcription failed:", response.status, responseText);
                    return Response.json(
                        { error: responseText || `Speech service returned HTTP ${response.status}` },
                        { status: response.status },
                    );
                }

                let result;
                try {
                    result = JSON.parse(responseText);
                } catch {
                    throw new Error("Speech service returned an invalid response");
                }
                const text = Array.isArray(result.combinedPhrases)
                    ? result.combinedPhrases.map((phrase) => phrase.text).filter(Boolean).join("\n")
                    : "";
                const locales = Array.isArray(result.phrases)
                    ? [...new Set(result.phrases
                        .map((phrase) => phrase.locale)
                        .filter((locale) => typeof locale === "string" && locale))]
                    : [];

                return Response.json({ text, locales });
            } catch (error) {
                console.error("Speech transcription error:", error);
                return Response.json({ error: error.message }, { status: 500 });
            }
        } else if (url.pathname === "/subtitle") {
            if (request.method !== "POST") {
                return new Response("Method not allowed", { status: 405 });
            }

            try {
                let body;
                try {
                    body = await request.json();
                } catch {
                    return new Response("Invalid JSON body", { status: 400 });
                }

                if (!body || typeof body !== "object") {
                    return new Response("Invalid JSON body", { status: 400 });
                }

                const { text, duration } = body;
                if (typeof text !== "string" || !text.trim() ||
                    typeof duration !== "number" || !Number.isFinite(duration) ||
                    duration <= 0 || !Number.isSafeInteger(Math.round(duration * 1000))) {
                    return new Response("Text and a valid audio duration are required", { status: 400 });
                }

                const subtitle = createSrt(text, duration);
                if (!subtitle) {
                    return new Response("No subtitle text found", { status: 400 });
                }
                return new Response(subtitle, {
                    headers: {
                        "Content-Type": "text/plain;charset=UTF-8",
                        "Content-Disposition": 'attachment; filename="subtitle.srt"',
                        "Access-Control-Allow-Origin": "*",
                    },
                });
            } catch (error) {
                console.error("Subtitle generation error:", error);
                return new Response(JSON.stringify({ error: error.message }), {
                    status: 500,
                    headers: {
                        "Content-Type": "application/json",
                        "Access-Control-Allow-Origin": "*",
                    },
                });
            }
        } else if (url.pathname === "/audio") {
            try {
                if (request.method === "POST") {
                    const body = await request.json();
                    const { text, rate, pitch, voice, voiceStyle } = body;

                    if (!text || !voice) {
                        return new Response("Missing required fields", { status: 400 });
                    }
                    const locale = getVoiceLocale(voice);
                    const styleExpression = voiceStyle
                        ? `<mstts:express-as style="${voiceStyle}">`
                        : "";
                    const styleExpressionEnd = voiceStyle ? "</mstts:express-as>" : "";
                    const ssml = `<speak xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" xmlns:emo="http://www.w3.org/2009/10/emotionml" version="1.0" xml:lang="${locale}">
                    <voice name="${voice}">
                    ${styleExpression}
                        <prosody rate="${rate}%" pitch="${pitch}%">
                        ${text}
                       </prosody>
                        ${styleExpressionEnd}
                    </voice>
                    </speak>`;
                
                    const audio = await speechApi(ssml, region,ttsHeaders);

                    return new Response(audio, {
                        headers: {
                            "Content-Type": "audio/mpeg",
                            "Access-Control-Allow-Origin": "*",
                        },
                    });
                } else {
                    return new Response("Method not allowed", { status: 405 });
                }
            } catch (error) {
                console.error("Error:", error);
                return new Response(JSON.stringify({ error: error.message }), {
                    status: 500,
                    headers: {
                        "Content-Type": "application/json",
                        "Access-Control-Allow-Origin": "*",
                    },
                });
            }
        }else if (url.pathname == "/legado") {
            const origin = url.origin
            const params = new URLSearchParams(url.search);
            // 获取查询参数中的文本
            // const text = params.get("text");
            // 获取查询参数中的语速
            const rate = params.get("rate");
            // 获取查询参数中的音高
            const pitch = params.get("pitch");
            // 获取查询参数中的音色
            const voice = params.get("voice");
            // 获取查询参数中的音色风格
            const voiceStyle = params.get("voiceStyle");

            const dataJson = {
                "concurrentRate": "",//并发率
                "contentType": "audio/mpeg",
                "header": "",
                "id": Date.now(),
                "lastUpdateTime": Date.now(),
                "loginCheckJs": "",
                "loginUi": "",
                "loginUrl": "",
                "name": `Azure  ${voice} ${voiceStyle} pitch: ${pitch} rate:${rate}`,
                "url": `${origin}/audio?text={{speakText}}&rate=${rate}&pitch=${pitch}&voice=${voice}&voiceStyle=${voiceStyle},{"method":"GET"}`,
            }

            return new Response(JSON.stringify(dataJson), {
                headers: {
                    "content-type": "application/json;charset=UTF-8",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Credentials": "true",
                    "Access-Control-Allow-Headers": "*",
                    "Access-Control-Allow-Methods": "*",
                    "ip": `Access cloudflare's ip:${clientIP}`
                },
            })



        } else if (url.pathname == "/sourcereader") {
            const origin = url.origin
            const params = new URLSearchParams(url.search);
            // 获取查询参数中的文本
            // const text = params.get("text");
            // 获取查询参数中的语速
            const rate = params.get("rate");
            // 获取查询参数中的音高
            const pitch = params.get("pitch");
            // 获取查询参数中的音色
            const voice = params.get("voice");
            // 获取查询参数中的音色风格
            const voiceStyle = params.get("voiceStyle");

            const dataJson = [{
                "customOrder": 100,
                "id": Date.now(),
                "lastUpdateTime": Date.now(),
                "name": ` ${voice} ${voiceStyle} pitch: ${pitch} rate:${rate}`,
                "url": `${origin}/audio?text={{speakText}}&rate=${rate}&pitch=${pitch}&voice=${voice}&voiceStyle=${voiceStyle},{"method":"GET"}`,
            }]
            return new Response(JSON.stringify(dataJson), {
                headers: {
                    "content-type": "application/json;charset=UTF-8",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Credentials": "true",
                    "Access-Control-Allow-Headers": "*",
                    "Access-Control-Allow-Methods": "*",
                    "ip": `Access cloudflare's ip:${clientIP}`
                },
            })
        }
        else {
            return new Response("page", {
                headers: {
                    "content-type": "text/html;charset=UTF-8",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Credentials": "true",
                    "Access-Control-Allow-Headers": "*",
                    "Access-Control-Allow-Methods": "*",
                    "ip": `Access cloudflare's ip:${clientIP}`
                },
            })
        }

    }
}