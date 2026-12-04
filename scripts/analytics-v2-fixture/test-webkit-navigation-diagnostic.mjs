import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
const {webkit:chromium,request:playwrightRequest}=createRequire(process.env.PLAYWRIGHT_INSTALL_PATH||process.cwd()+'/package.json')('playwright');
// Isolated synthetic Playwright tests only; no customer or hosted credentials.
assert.equal(process.env.CI,'true');
assert.equal(process.env.VERCEL_ENV,'preview');
assert.equal(process.env.SUPABASE_SERVICE_ROLE_KEY,'ci-placeholder-not-a-real-key');
assert.equal(process.env.STRIPE_SECRET_KEY,'sk_test_ci_placeholder');
assert.equal(process.env.SPENDSHIFT_ALLOW_PREVIEW_PAYMENTS,'false');
assert.equal(process.env.SPENDSHIFT_AGGREGATE_METRICS_ENABLED,'false');
assert.equal(process.env.NEXT_PUBLIC_SITE_URL,'http://127.0.0.1:3000');
assert.ok(!process.env.VERCEL);
const base='http://127.0.0.1:3000';
const server=spawn('npm',['run','start','--','--hostname','127.0.0.1'],{stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:'3000'}});
let logs='';for(const stream of [server.stdout,server.stderr])stream.on('data',x=>{logs+=x.toString();if(logs.length>120000)logs=logs.slice(-120000);});
fs.mkdirSync('test-artifacts',{recursive:true});
const high=['Almost daily','Yes — at least one unused','Never','Daily',"I honestly don't know","I honestly don't know",'Almost daily','Lower my bills'];
const getAnswers=()=>high.slice();
const auditLabel=answer=>answer==='Yes — at least one unused'?'Yes, at least one is unused':answer==='No — I use them all'?'No, I use them all':answer;
let tests=0;let browser;let activeTest='startup';let currentCase='startup';
async function test(name,fn){activeTest=name;await fn();tests++;console.log('PASS '+name);}
async function noOverflow(page){const details=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,oversized:[...document.querySelectorAll('*')].map(el=>({tag:el.tagName,cls:typeof el.className==='string'?el.className.slice(0,75):'',right:Math.round(el.getBoundingClientRect().right),left:Math.round(el.getBoundingClientRect().left)})).filter(x=>x.right>innerWidth+2||x.left < -2).slice(0,12)}));assert.ok(details.scrollWidth<=details.width+2,'Page overflows the viewport at '+page.url()+' '+JSON.stringify(details));}
async function go(page,url){
 // The preview-only questionnaire becomes usable when its demo control renders.
 // Waiting for unrelated resource activity to become idle can falsely time out
 // in WebKit even though the application is ready. Keep the HTTP, URL and
 // rendered-control requirements; do not retry a failed navigation.
 if(url!=='/personalise'){await page.goto(base+url,{waitUntil:'networkidle'});return;}
 const pending=new Map(),failed=[];const began=Date.now();console.log('SS_NAV_START '+JSON.stringify({scenario:currentCase,priorPath:new URL(page.url()).pathname}));
 const started=r=>{pending.set(r,r.resourceType());if(r.isNavigationRequest())console.log('SS_DOCUMENT_REQUEST '+currentCase);};
 const reply=r=>{if(r.request().isNavigationRequest())console.log('SS_DOCUMENT_RESPONSE '+JSON.stringify({scenario:currentCase,status:r.status()}));};
 const finished=r=>pending.delete(r);
 const failure=r=>{pending.delete(r);if(failed.length<20)failed.push(r.resourceType());};
 page.on('request',started);page.on('requestfinished',finished);page.on('requestfailed',failure);page.on('response',reply);
 try{
  const response=await page.goto(base+url,{waitUntil:'domcontentloaded'});
  assert.ok(response?.ok(),'Synthetic personalisation document must return success');
  assert.equal(new URL(page.url()).pathname,'/personalise','Personalisation navigation must reach the intended page');
  await page.locator('#demo').waitFor({state:'visible',timeout:10000});console.log('SS_NAV_READY '+JSON.stringify({scenario:currentCase,ms:Date.now()-began}));
 }catch(error){
  // Log only coarse resource types, never URLs, queries, bodies or credentials.
  console.error('Personalisation readiness failed; outstanding resource types:',JSON.stringify([...pending.values()]),'failed resource types:',JSON.stringify(failed));
  throw error;
 }finally{
  page.off('request',started);page.off('requestfinished',finished);page.off('requestfailed',failure);page.off('response',reply);
 }
}
 // A client-rendered test plan reads sessionStorage after navigation. URL readiness
 // alone does not establish that the report has been rendered. Wait on the
 // actual report heading and requested article, retaining every content check.
 async function waitForPlan(page){
   await page.getByText('YOUR SPENDSHIFT SAVINGS PLAN',{exact:true}).waitFor({state:'visible',timeout:10000});
   await page.getByRole('heading',{name:/^Your (\d+ areas? to check|simple money plan)$/,level:1}).waitFor({state:'visible',timeout:10000});
 }
 async function revealReportArea(page,area){
   await area.waitFor({state:'attached',timeout:10000});
   if(!await area.isVisible()){
     const wrapper=page.locator('details').filter({has:area});
     await wrapper.locator('summary').first().click();
   }
   await area.waitFor({state:'visible',timeout:10000});
 }
async function next(page){await page.getByRole('button',{name:'Next',exact:true}).click();await page.waitForTimeout(180);}
try{
 for(let i=0;i<90;i++){try{const r=await fetch(base+'/');if(r.ok)break;}catch{}if(i===89)throw new Error('Local app did not start: '+logs.slice(-3000));await new Promise(r=>setTimeout(r,1000));}

 const scenarios=[
  {name:'fresh-desktop',viewport:{width:1280,height:900},sequence:false},
  {name:'fresh-mobile',viewport:{width:375,height:812},sequence:false},
  {name:'preceding-sequence-desktop',viewport:{width:1280,height:900},sequence:true}
 ];
 const outcomes=[];
 for(const scenario of scenarios){
  currentCase=scenario.name;
  console.log('SS_CASE_START '+currentCase);
  browser=await chromium.launch({headless:true});
  const viewport=scenario.viewport;
  const context=await browser.newContext({viewport});const page=await context.newPage();
  page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(15000);
  const before=tests;
  try{
   if(scenario.sequence){
  await test('guided all-seven questionnaire and report '+viewport.width,async()=>{
   await go(page,'/personalise');await page.locator('#demo').selectOption('all-seven');
   for(let step=0;step<7;step++){
    const heading=await page.locator('section h2').last().innerText();
    if(heading==='Takeaway and eating out'){
      await page.locator('input[name=takeawayMealMode][value=both]').check();
      await page.locator('#takeawayOrder').fill('30');
      await page.locator('#takeawayOrdersPerWeek').fill('4');
      await page.locator('#takeawaySwapPerWeek').fill('1');
      await page.locator('#takeaway-home-cost summary').click();await page.locator('#takeawayReplacementCost').fill('10');
      await page.locator('#restaurantOrdersPerWeek').fill('2');
      await page.locator('#restaurantOrder').fill('80');
      await page.locator('#restaurantSwapPerWeek').fill('1');
      await page.locator('#restaurant-home-cost summary').click();await page.locator('#restaurantReplacementCost').fill('20');
    }
    if(heading==='Subscriptions'){await page.locator('#subscriptionsMonthly').fill('70');await page.locator('#unusedSubscriptionChoice').selectOption('no');assert.equal(await page.locator('#unusedSubscriptionMonthly').count(),0);}
    if(heading==='Small everyday buys'){await page.locator('#convenienceWeekly').fill('100');assert.equal(await page.locator('#convenienceOverlap').count(),1);await page.locator('#convenienceOverlap').selectOption('no');assert.match(await page.locator('section').last().innerText(),/Do not count takeaway or restaurant meals here/);await page.locator('#convenienceGoalWeekly').fill('70');}
    if(heading==='Insurance'){assert.match(await page.locator('section').last().innerText(),/What insurance do you pay for/);assert.ok((await page.locator('#policy-period-0').boundingBox()).y < (await page.locator('#policy-cost-0').boundingBox()).y);await page.locator('#policy-type-0').selectOption('Car');await page.locator('#policy-period-0').selectOption('fortnight');await page.locator('#policy-cost-0').fill('70');await page.locator('#policy-renewal-0').selectOption('soon');assert.match(await page.locator('section').first().innerText(),/Combined yearly cost so far: \$1,820/);await page.getByRole('button',{name:'Add another policy'}).click();await page.locator('#policy-type-1').selectOption('CTP / Green Slip');await page.locator('#policy-period-1').selectOption('quarter');assert.match(await page.locator('section').first().innerText(),/covers only the 1 policy with a price/);await page.locator('#policy-cost-1').fill('250');assert.match(await page.locator('section').first().innerText(),/Combined yearly cost so far: \$2,820/);}
    if(heading==='Phone and internet'){await page.locator('input[name=phoneService][value=both]').check();await page.locator('#mobileMonthly').fill('55');await page.locator('#internetMonthly').fill('90');await page.locator('input[name=phoneService][value=not_sure]').check();assert.equal(await page.locator('#mobileMonthly').count(),0);assert.equal(await page.locator('#internetMonthly').count(),0);await page.locator('input[name=phoneService][value=mobile]').check();assert.equal(await page.locator('#mobileMonthly').inputValue(),'');await page.locator('#mobileMonthly').fill('55');assert.equal(await page.locator('#internetMonthly').count(),0);}
    if(heading==='Power and gas'){await page.locator('#state').selectOption('NSW');assert.ok((await page.locator('#electricityPeriod').boundingBox()).y < (await page.locator('#electricityBill').boundingBox()).y);await page.locator('#electricityPeriod').selectOption('quarter');await page.locator('#electricityBill').fill('520');await page.locator('#hasGas').selectOption('yes');assert.ok((await page.locator('#gasPeriod').boundingBox()).y < (await page.locator('#gasMonthly').boundingBox()).y);await page.locator('#gasPeriod').selectOption('quarter');await page.locator('#gasMonthly').fill('300');}
    if(heading==='Unplanned shopping'){await page.locator('#unplannedArea').selectOption('Online shopping');await page.locator('#shoppingTrigger').selectOption('I enjoy shopping');assert.equal(await page.locator('#shoppingTrigger').inputValue(),'I enjoy shopping');}
    await noOverflow(page);await next(page);
   }
   assert.equal(await page.getByRole('button',{name:'Previous question',exact:true}).count(),0,'Final review has no Previous question');
   assert.equal(await page.getByRole('button',{name:/^Check or edit /}).count(),7,'Seven review areas remain editable');
   await page.getByRole('button',{name:'Make my plan',exact:true}).click();await page.waitForURL('**/plan-preview');await waitForPlan(page);
   await page.waitForSelector('h1');const body=await page.locator('body').innerText();assert.match(body,/7 areas to check/);assert.match(body,/Your goal is to lower your bills/);
   const first=await page.locator('article h2').first().innerText();assert.equal(first,'Insurance');
   const subs=page.locator('#area-subscriptions');await revealReportArea(page,subs);assert.match(await subs.innerText(),/You pay about \$70 a month for subscriptions/);
   const takeaway=page.locator('#area-takeaway');await revealReportArea(page,takeaway);assert.match(await takeaway.innerText(),/Total usual weekly cost for the meals you listed: \$280/);assert.match(await takeaway.innerText(),/Possible total reduction: \$80 a week/);assert.match(await takeaway.innerText(),/Cafés and restaurants/);
   const shoppingCard=page.locator('#area-unplanned');await revealReportArea(page,shoppingCard);assert.match(await shoppingCard.innerText(),/fine to enjoy shopping/i);
   const insuranceCard=page.locator('#area-insurance');assert.match(await insuranceCard.innerText(),/\$2,820/);
   const energyCard=page.locator('#area-energy');assert.match(await energyCard.innerText(),/\$300 \/ 3 months/);
   await noOverflow(page);await page.screenshot({path:'test-artifacts/seven-area-plan-'+viewport.width+'.png',fullPage:true});
  });
  await test('optional tracker shows verified progress, prevents duplicates, and restores edits '+viewport.width,async()=>{
   const tracker=page.getByRole('region',{name:'See what your changes are worth'});
   assert.equal(await tracker.locator('form').count(),0,'Optional tracker must start compact');
   assert.match(await tracker.innerText(),/Nothing recorded yet/);
   await tracker.getByRole('button',{name:'Record my first change'}).click();
   let form=tracker.locator('#savings-progress-form');
   await form.getByLabel('Which part of your plan changed?').selectOption('subscriptions');
   await form.getByLabel('Before ($)',{exact:true}).fill('70');
   await form.getByLabel('Now ($)',{exact:true}).fill('50');
   await form.getByLabel('One-off switching or cancellation fees ($), if any').fill('5');
   await form.locator('input[type=date]').fill('2026-11-01');
   await form.locator('input[type=checkbox]').check();
   await form.getByRole('button',{name:'Save my change'}).click();
   assert.equal(await tracker.locator('form').count(),0,'Form collapses after a saved result');
   let totals=await tracker.locator('[aria-label="Your recorded spending changes"]').innerText();
   assert.match(totals,/\$20 less/,'Ongoing monthly reduction must exclude a one-off fee');
   assert.match(totals,/\$235 less/,'First-year illustration must include the one-off fee exactly once');
   assert.match(await tracker.innerText(),/not money already in your bank/);
   await page.reload({waitUntil:'networkidle'});
   const restored=page.getByRole('region',{name:'See what your changes are worth'});
   await restored.getByRole('button',{name:'Update my progress'}).waitFor();
   totals=await restored.locator('[aria-label="Your recorded spending changes"]').innerText();
   assert.match(totals,/\$235 less/,'Existing saved changes survive reload');
   await restored.getByRole('button',{name:'Update my progress'}).click();
   form=restored.locator('#savings-progress-form');
   await form.getByLabel('Which part of your plan changed?').selectOption('subscriptions');
   await form.getByLabel('Before ($)',{exact:true}).fill('70');
   await form.getByLabel('Now ($)',{exact:true}).fill('30');
   await form.locator('input[type=checkbox]').check();
   await form.getByRole('button',{name:'Save my change'}).click();
   assert.match(await form.getByRole('alert').innerText(),/already track this area/,'Must prevent double counting');
   await restored.getByRole('button',{name:'Close tracker form'}).click();
   await restored.getByRole('button',{name:'Edit'}).click();
   form=restored.locator('#savings-progress-form');
   await form.getByLabel('Now ($)',{exact:true}).fill('40');
   await form.locator('input[type=checkbox]').check();
   await form.getByRole('button',{name:'Save updated result'}).click();
   totals=await restored.locator('[aria-label="Your recorded spending changes"]').innerText();
   assert.match(totals,/\$30 less/);
   assert.match(totals,/\$355 less/);
   await noOverflow(page);
  });
  await test('one-off shopping stays separate from recurring savings '+viewport.width,async()=>{
   const c=await browser.newContext({viewport});const shopping=await c.newPage();
   await go(shopping,'/report-preview?customer=all-seven');
   const tracker=shopping.getByRole('region',{name:'See what your changes are worth'});
   await tracker.getByRole('button',{name:'Record my first change'}).click();
   let form=tracker.locator('#savings-progress-form');
   await form.getByLabel('Which part of your plan changed?').selectOption('unplanned');
   assert.equal(await form.getByLabel('How often are these costs paid?').count(),0,'One-off shopping must not ask for a recurring frequency');
   await form.getByLabel('Price of the purchase ($)').fill('60');
   await form.getByLabel('What you spent instead ($)').fill('0');
   await form.getByLabel('Other one-off costs ($), if any').fill('0');
   await form.locator('input[type=date]').fill('2026-11-01');
   await form.locator('input[type=checkbox]').check();
   await form.getByRole('button',{name:'Save my change'}).click();
   const oneOff=tracker.getByLabel('One-time spending change');
   assert.match(await oneOff.innerText(),/\$60 less/);
   assert.match(await oneOff.innerText(),/Not projected into monthly or yearly totals/);
   assert.equal(await tracker.getByLabel('Your recorded spending changes').count(),0,'One purchase must not display a false recurring total');
   await shopping.reload({waitUntil:'networkidle'});
   const restored=shopping.getByRole('region',{name:'See what your changes are worth'});
   assert.match(await restored.getByLabel('One-time spending change').innerText(),/\$60 less/,'One-time entries survive reload');
   await restored.getByRole('button',{name:'Update my progress'}).click();
   form=restored.locator('#savings-progress-form');
   await form.getByLabel('Which part of your plan changed?').selectOption('subscriptions');
   await form.getByLabel('Before ($)',{exact:true}).fill('70');
   await form.getByLabel('Now ($)',{exact:true}).fill('50');
   await form.locator('input[type=checkbox]').check();
   await form.getByRole('button',{name:'Save my change'}).click();
   const totals=await restored.getByLabel('Your recorded spending changes').innerText();
   assert.match(totals,/\$20 less/);
   assert.match(totals,/\$240 less/,'First-year total must include only recurring spending');
   assert.match(await restored.getByLabel('One-time spending change').innerText(),/\$60 less/);
   await noOverflow(shopping);
   await c.close();
  });

   }
  await test('paid tracker excludes bills a buyer explicitly does not pay '+viewport.width,async()=>{
   await go(page,'/personalise');await page.locator('#demo').selectOption('household-bills');
   await page.locator('input[name=phoneService][value=mobile]').check();
   await page.locator('#mobileMonthly').fill('45');
   await next(page);
   await page.locator('#electricityPeriod').selectOption('quarter');
   await page.locator('#electricityBill').fill('400');
   await page.locator('#hasGas').selectOption('no');
   await next(page);
   await page.getByRole('button',{name:'Make my plan',exact:true}).click();
   await page.waitForURL('**/plan-preview');await waitForPlan(page);
   const tracker=page.getByRole('region',{name:'See what your changes are worth'});
   await tracker.getByRole('button',{name:/^(Record my first change|Update my progress)$/}).click();
   const opts=await tracker.getByLabel('Which part of your plan changed?').locator('option').allTextContents();
   assert.ok(opts.includes('Mobile phone')&&opts.includes('Electricity'));
   assert.equal(opts.includes('Home internet'),false,'Mobile-only customers should not see internet tracking');
   assert.equal(opts.includes('Gas'),false,'Customers who do not pay gas should not see gas tracking');
   await noOverflow(page);
  });

   outcomes.push({scenario:currentCase,passed:true,groups:tests-before});
   console.log('SS_CASE_PASS '+JSON.stringify(outcomes.at(-1)));
  }catch(error){
   outcomes.push({scenario:currentCase,passed:false,groups:tests-before,activeTest,errorType:error?.name||'Error'});
   console.error('SS_CASE_FAIL '+JSON.stringify(outcomes.at(-1)));
   console.error(error);
   // Independent API request to the same isolated, non-paid questionnaire.
   // This is a diagnostic observation only and never clears a failed case.
   const independent=await playwrightRequest.newContext({baseURL:base});
   try{
    const began=Date.now();
    const response=await independent.get('/personalise',{timeout:3000,failOnStatusCode:false});
    console.log('SS_SERVER_PROBE '+JSON.stringify({scenario:currentCase,status:response.status(),ms:Date.now()-began}));
   }catch(error){console.log('SS_SERVER_PROBE '+JSON.stringify({scenario:currentCase,errorType:error?.name||'Error'}));}
   finally{await independent.dispose();}
  }finally{
   await context.close().catch(()=>{});await browser.close().catch(()=>{});browser=undefined;
  }
 }
 console.log('SS_WEBKIT_DIAGNOSTIC_SUMMARY '+JSON.stringify(outcomes));
 if(outcomes.some(x=>!x.passed))process.exitCode=1;
}catch(error){fs.writeFileSync('test-artifacts/webkit-diagnostic-server-log.txt',logs);console.error(error);process.exitCode=1;}
finally{await browser?.close().catch(()=>{});server.kill('SIGTERM');process.exit(process.exitCode||0);}
