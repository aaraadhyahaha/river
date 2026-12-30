const { app, BrowserWindow } = require('electron')
app.whenReady().then(() => new BrowserWindow({ width: 1200, height: 800 }).loadFile(__dirname + '/page.html'))
app.on('window-all-closed', () => app.quit())
