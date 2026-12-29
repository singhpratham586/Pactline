import { test, expect, type Page } from '@playwright/test'

function button(page: Page, name: string) {
  return page.getByRole('button', {name, exact:true})
}
const detail = '/app/orders/PO-10482'

test('CSV preview validates, de-duplicates and persists only mapped valid rows', async ({page}) => {
  await page.goto('/app/orders')
  await button(page,'Import orders').click()
  await page.getByText('Paste CSV data').click()
  const csv = [
    'id,supplier,item,quantity,due,needBy,assigned_person',
    'PO-10607,Alder Works,"Steel, machined",40,2026-09-16,2026-09-17,Maya Rao',
    'PO-10482,Alder Works,Duplicate,500,2026-09-11,2026-09-17,Maya Rao',
    'PO-10608,Alder Works,Invalid,-1,2026-02-30,2026-09-17,Maya Rao',
  ].join('\n')
  await page.getByLabel('CSV data',{exact:true}).fill(csv)
  await page.getByRole('combobox',{name:'Buyer'}).selectOption({label:'assigned_person'})
  await expect(page.getByText('1 ready · 2 skipped')).toBeVisible()
  await expect(page.getByText('Duplicate · skipped')).toBeVisible()
  await button(page,'Import 1 valid order').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Filter orders').fill('PO-1060')
  await expect(page.locator('.pl-order')).toHaveCount(1)
  await expect(page.locator('.pl-order')).toContainText('Steel, machined')
  await page.reload()
  await expect(page.locator('.pl-order')).toHaveCount(1)
})

test('Match an unlinked reply and retrieve a scoped text note',async({page})=>{
  await page.goto('/app/inbox')
  await page.getByText('Attach document').first().click()
  await page.getByLabel('Attach text to mail-2').setInputFiles({
    name:'inspection.txt',mimeType:'text/plain',buffer:Buffer.from('Hold last lot for inspection.')
  })
  const note=page.getByRole('link',{name:/inspection.txt/})
  await expect(note).toBeVisible()
  await button(page,'Documents').click()
  await expect(note).toBeVisible()
  const response = await page.request.get((await note.getAttribute('href'))!)
  expect(await response.text()).toBe('Hold last lot for inspection.')
  await page.getByRole('button',{name:/Unmatched/}).click()
  await page.getByLabel('Confirmed order link').selectOption('PO-10476')
  await button(page,'Link reply').click()
  await expect(page.getByText('All messages matched')).toBeVisible()
  await page.goto('/app/orders/PO-10476')
  await expect(button(page,'Accept 120 units')).toBeVisible()
})

test('Sandbox meeting, reviewed transcript and simulated ERP conflict',async ({page})=>{
  await page.setViewportSize({width:390,height:860})
  await page.goto(detail)
  await button(page,'Propose meeting').click()
  await page.getByLabel('Supplier time').selectOption({index:2})
  await button(page,'Approve proposal').click()
  await expect(page.getByRole('link',{name:'Calendar file'})).toHaveAttribute('href',/^data:text\/calendar/)
  await button(page,'Add transcript').click()
  await page.getByLabel('Supplier transcript').fill('We will deliver 350 units on 16 September.')
  await button(page,'Extract delivery details').click()
  await button(page,'Accept 350 units').click()
  await expect(page.getByText(/350 promised by 17 Sep/)).toBeVisible()
  await button(page,'Record receipt').click()
  await button(page,'Save receipt').click()
  await button(page,'Simulate version conflict').click()
  await button(page,'Reload ERP version').click()
  await button(page,'Approve simulated update').click()
  await expect(page.getByText(/350 received · Synced at v3/)).toBeVisible()
})

test('Auditor cannot approve a purchase order and can return to the buyer session',async ({page})=>{
  await page.goto('/app/today')
  await page.getByRole('button',{name:/Demo workspace/}).click()
  await button(page,'View as read-only auditor').click()
  await expect(page.getByText(/Auditor view is read-only/)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByLabel('Order, supplier or item').fill('Alder Works')
  await page.getByRole('dialog').getByRole('link',{name:/PO-10482/}).click()
  await expect(page.getByText('Review commitment',{exact:true})).toBeVisible()
  await expect(button(page,'Accept 300 units')).toHaveCount(0)
  await button(page,'Switch role').click()
  await button(page,'Return to demo buyer').click()
  await expect(button(page,'Accept 300 units')).toBeVisible()
})

test('A second tab cannot approve an earlier text after the draft changes',async({page,context})=>{
  await page.goto(detail)
  await button(page,'Accept 300 units').click()
  await expect(button(page,'Approve follow-up')).toBeVisible()
  const other = await context.newPage()
  await other.goto(detail)
  await button(other,'Edit draft').click()
  await other.getByLabel('Draft text').fill('Please confirm the remaining 200 units for PO-10482.')
  await button(other,'Save revision').click()
  await expect(other.getByText('Draft saved for review')).toBeVisible()
  await button(page,'Approve follow-up').click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Your action was not applied')
  await button(page,'Reload').click()
  await expect(page.locator('.pl-review')).toContainText('Please confirm the remaining 200 units for PO-10482.')
  await other.close()
})
