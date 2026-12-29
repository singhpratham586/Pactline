/** Optional test-credential connectivity probe, isolated from application contacts. */
export async function testVoiceCredentials() {
  const sid=process.env.TWILIO_TEST_SID, key=process.env.TWILIO_TEST_TOKEN
  if (process.env.PACT_VOICE_TEST!=='enabled' || !sid || !/^AC[a-f0-9]{32}$/i.test(sid) || !key)
    throw new Error('Twilio test credentials are unconfigured.')
  const response=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+sid+'/Calls.json',{
    method:'POST',signal:AbortSignal.timeout(7000),redirect:'error',
    headers:{Authorization:'Basic '+Buffer.from(sid+':'+key).toString('base64')},
    body:new URLSearchParams({From:'+15005550006',To:'+15005550006',Url:'https://example.invalid/test-only'})
  })
  if (!response.ok) throw new Error('Test credential probe failed.')
  return {mode:'Test',accepted:true}
}
