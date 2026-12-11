Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
proxyEntry = baseDir & "\node_modules\@srbhptl39\mcp-superassistant-proxy\dist\index.js"
WshShell.CurrentDirectory = baseDir
If Not fso.FileExists(proxyEntry) Then
  WshShell.Run "cmd.exe /c npm install --no-audit --no-fund && node """ & proxyEntry & """ --config """ & baseDir & "\mcp-config.json"" --outputTransport sse --port 3006", 0, False
Else
  WshShell.Run "node """ & proxyEntry & """ --config """ & baseDir & "\mcp-config.json"" --outputTransport sse --port 3006", 0, False
End If
