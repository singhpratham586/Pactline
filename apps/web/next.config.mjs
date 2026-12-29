import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../../', import.meta.url))
const config = {
  outputFileTracingRoot: root,
  outputFileTracingIncludes: {
    '/api/**': ['../../node_modules/@prisma/client/**/*', '../../node_modules/.prisma/client/**/*']
  },
  devIndicators: false,
  poweredByHeader: false,
  serverExternalPackages: ['@nestjs/common','@nestjs/core','@nestjs/platform-express','@prisma/client','bullmq','ioredis','nodemailer'],
  experimental: { cpus: 3 },
  async headers() {
    return [{source: '/:path*', headers:[
      {key:'X-Content-Type-Options', value:'nosniff'},
      {key:'X-Frame-Options', value:'DENY'},
      {key:'Referrer-Policy', value:'strict-origin-when-cross-origin'},
      {key:'Permissions-Policy', value:'camera=(), microphone=(), geolocation=()'}
    ]}]
  }
}
export default config
