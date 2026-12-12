' Starts Plotter's desktop app with no terminal window: the built app (rebuilt first when the code changed, about
' 3 s, with a small splash meanwhile), never the dev server. The desktop shortcut runs this file (wscript
' scripts\plotter.vbs); it lives in the repo and nothing rewrites it, so a start never finds it missing. It runs the
' launcher with node directly: through npm start it took 0.8 s longer. See scripts\start.mjs.
Set fs = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName))
sh.Run "node scripts\start.mjs", 0, False
