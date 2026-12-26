window.stops = 0
export function openGbaGift(id, handlers, { signal }) {
  window.giftHandlers = handlers
  window.giftSignal = signal
  return new Promise((resolve) => {
    window.openGift = () =>
      resolve({
        setGift() {},
        decide() {},
        async stop() {
          window.stops++
          if (window.failStop) throw Error('Simulated stop failure')
        },
      })
  })
}
