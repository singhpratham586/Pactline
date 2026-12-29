import {defineConfig} from '@playwright/test'
import {existsSync} from 'node:fs'
const baseURL=process.env.APP_URL || 'http://localhost:3100'
export default defineConfig({
  testDir:'tests',testMatch:'**/*.spec.ts',workers:1,timeout:100000,expect:{timeout:14000},
  reporter:'list',
  use:{
    baseURL, actionTimeout:15000,
    channel:process.platform==='win32' && existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined,
    viewport:{width:1440,height:900}, trace:'retain-on-failure'
  },
  webServer:process.env.APP_URL?undefined:{command:'npm run start',url:baseURL,reuseExistingServer:!process.env.CI,timeout:120000}
})
