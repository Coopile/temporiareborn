TEMPORIA PLAY BUTTON PATCH

WHAT THIS PATCH DOES
- Replaces public/index.html with a version where the game detail Play button is enabled.
- Clicking Play opens the Windows custom URL: temporia-player://play?placeId=...&name=...

IMPORTANT LIMITATION
This is the website-to-Windows handoff, not a proven working game join. The supplied JoinLauncher.exe crashes when run without arguments and is from a different revival (old hardcoded domains). Its expected argument format is not documented in the supplied files, so this patch does NOT claim that passing a custom URL makes it load the game. The protocol handler below makes the click reach the launcher with the URL argument so that behavior can be tested.

INSTALL WEBSITE PATCH
1. Back up your existing Temporia project's public/index.html.
2. Replace it with this index.html.
3. Deploy/restart the site as you normally do.

INSTALL WINDOWS HANDOFF (Windows PC where Client folder lives)
1. Put JoinTemporia.bat beside JoinLauncher.exe in your Client folder.
2. Right-click Install-Temporia-Protocol.bat and choose Run as administrator.
3. Edit Install-Temporia-Protocol.bat if your client folder is not C:\Temporia\Client.
4. Click Play on a game's detail page. Windows should call JoinLauncher.exe and pass the temporia-player URL.

If JoinLauncher still errors, the remaining blocker is its required legacy join arguments/server endpoints. The website cannot bypass that requirement by itself.
