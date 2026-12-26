# 仅手动验证已配置的共享服务。该脚本会提交一条示例问题。
$workerBase = $env:UJN_AI_WORKER_URL
$siteId = $env:UJN_AI_PUBLIC_ID
if (-not $workerBase -or $siteId -notmatch '^[a-z0-9._-]{1,128}$' -or $siteId -match '^REPLACE_') {
    throw '请先设置 UJN_AI_WORKER_URL 和 UJN_AI_PUBLIC_ID（公开站点标识）。'
}
$endpoint = [System.Uri]::new($workerBase.TrimEnd('/') + '/api/chat')
if ($endpoint.Scheme -ne 'https' -or $endpoint.Query -or $endpoint.Fragment -or $endpoint.UserInfo) {
    throw 'Worker 基础网址应为 HTTPS，不应包含用户信息、查询参数或片段。'
}
$origin = if ($env:SITE_URL) { ([System.Uri]$env:SITE_URL).GetLeftPart([System.UriPartial]::Authority) } else { 'https://ujn.matehub.top' }
$body = '{"question":"济南大学位于哪里？","context":"济南大学位于山东省济南市。"}'
$response = Invoke-WebRequest -Uri $endpoint `
    -Method POST -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8' `
    -Headers @{'Origin' = $origin; 'X-Access-Token' = $siteId } `
    -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 20 -ErrorAction Stop
Write-Host "HTTP $($response.StatusCode)"
Write-Host $response.Content
