
# ==========================================
# Azure Speech - MP3 转文字
# ==========================================

# Azure Speech 配置
$Endpoint = "https://eastus.api.cognitive.microsoft.com"
$ApiKey = "YOUR_API_KEY_HERE"

# MP3 文件路径
$AudioFile = "G:\audio\test.mp3"

# 输出文字文件
$OutputFile = "G:\audio\test.txt"

# API 地址
$Url = "$Endpoint/speechtotext/transcriptions:transcribe?api-version=2025-10-15"

# 请求 Header
$Headers = @{
    "Ocp-Apim-Subscription-Key" = $ApiKey
}

# 检查文件
if (!(Test-Path $AudioFile)) {
    Write-Host "MP3 文件不存在！" -ForegroundColor Red
    exit
}

try {
    Write-Host "正在上传 MP3 文件并进行语音识别..."

    # 请求参数
    $Form = @{
        audio = Get-Item $AudioFile
        definition = '{"locales":["zh-CN"]}'
    }

    # 调用 Azure Speech API
    $Response = Invoke-RestMethod `
        -Uri $Url `
        -Method POST `
        -Headers $Headers `
        -Form $Form

    # 获取识别结果
    $Text = ($Response.combinedPhrases |
        ForEach-Object { $_.text }) -join "`r`n"

    # 保存文字
    $Text | Out-File -FilePath $OutputFile -Encoding utf8

    Write-Host ""
    Write-Host "语音识别成功！" -ForegroundColor Green
    Write-Host "识别结果："
    Write-Host $Text
    Write-Host ""
    Write-Host "文件已保存：$OutputFile"

}
catch {
    Write-Host "语音识别失败！" -ForegroundColor Red
    Write-Host $_.Exception.Message

    if ($_.ErrorDetails.Message) {
        Write-Host $_.ErrorDetails.Message
    }
}
