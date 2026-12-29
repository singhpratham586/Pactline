const name = 'Pactline'
export const brand = {
  name,
  descriptor: 'AI supplier coordination',
  title: name + ' — AI supplier coordination',
  description: 'Track overdue purchase orders, check supplier promises against the original message and catch shortages before production.',
  signature: 'Procurement team · ' + name,
  mark: ['M1 12 8 2h19c5 0 7 4 4 8l-7 10H13l7-10H7l-1.4 2Z','M1 30l12-17h6L7 30Z'],
  links: { home: '/', demo: '/app/today?demo=1', signIn: '/app/today?signin=1', case: '/app/orders/PO-10482?demo=1' }
} as const
