# Uploaded ROM hacks

Arcade → New adventure → Play a ROM Hack opens a link to Hackdex, a .gba
file picker, and the previous uploads for the selected game. The external
link opens in a new tab. All ROM preparation happens outside PkCamp.

The filename without its extension supplies the title. PkCamp checks the GBA
header, stores the bytes in local IndexedDB under their SHA-256 hash, then
creates an adventure in the selected storage provider. Uploading the same
bytes again reopens the existing adventure. Different files can share a title.

Save history follows the adventure across devices when using Dropbox. ROM
bytes stay on the device. On another device the player accepts the matching
.gba to resume. Older adventures keep their titles, save IDs and cached ROMs.
