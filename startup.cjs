const { app } = require('electron')

if (app.requestSingleInstanceLock()) {
  const {focusMainWindow} = require('./main.js')
  app.on('second-instance',focusMainWindow)
} else {
  app.quit()
}
