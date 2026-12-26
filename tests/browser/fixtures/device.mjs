window.reads = 0
export const device = {
  supported: true,
  state: 'disconnected',
  connect: () =>
    new Promise((resolve) => {
      window.connectDevice = resolve
    }),
  readSave: () =>
    new Promise((resolve) => {
      window.reads++
      window.finishRead = resolve
    }),
  disconnect: async () => {},
}
