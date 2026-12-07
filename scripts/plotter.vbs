' Starts Plotter's desktop app with no terminal window: the built app (rebuilt first when the code changed, about
' 3 s), never the dev server. The desktop shortcut runs this file (wscript scripts\plotter.vbs); it lives in the
' repo and nothing rewrites it, so a start never finds it missing. See scripts\start.mjs.
Set fs = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName))
sh.Run "cmd /c npm start", 0, False
