import {test,expect} from '@playwright/test'

test('proposal viewer renders enabled sections and records only consented interactions using an isolated API fixture',async({page})=>{
 const token='a'.repeat(43)
 const events:string[]=[]
 let revoked=false
 // This fixture isolates the viewer. The opt-in workspace test exercises live publication and revocation.
 await page.route('**/api/p/'+token,async route=>{
   if(revoked)return route.fulfill({status:404,json:{error:'Proposal not found.'}})
   if(route.request().method()==='POST'){
     events.push(route.request().postDataJSON().event)
     return route.fulfill({json:{data:{recorded:true}}})
   }
   return route.fulfill({json:{data:{
     proposal:{title:'Agency QA proposal',currency:'USD',price:1500,timeline:'Three weeks',created_at:'2026-01-01'},
     sections:[{key:'intro',title:'Project scope',body:'Improve the contact form.',enabled:true},{key:'private',title:'Internal notes',body:'Hidden material',enabled:false},{key:'contact',title:'Next steps',body:'Contact the agency to discuss the work.',enabled:true}],
     branding:{name:'Agency QA',contact_email:'owner@example.test'},findings:[],attribution:true
   }}})
 })
 await page.goto('/p/'+token)
 await expect(page.getByRole('heading',{name:'Agency QA proposal'})).toBeVisible()
 await expect(page.getByText('Hidden material')).toHaveCount(0)
 expect(events).toEqual([])
 await page.getByRole('button',{name:'Decline'}).click()
 await expect(page.getByRole('button',{name:'Mark section reviewed'})).toHaveCount(0)
 await page.reload()
 await page.getByRole('button',{name:'Allow analytics'}).click()
 await expect.poll(()=>events.includes('opened')).toBe(true)
 await page.getByRole('button',{name:'Mark section reviewed'}).first().click()
 await expect.poll(()=>events.includes('section')).toBe(true)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true)
 revoked=true
 await page.reload()
 await expect(page.getByRole('main').getByRole('alert')).toHaveText('Proposal not found.')
 await expect(page.getByText('Improve the contact form.')).toHaveCount(0)
})

test('signed-out requests cannot access customer or admin APIs',async({request})=>{
 for(const path of ['/api/workspace','/api/admin','/api/prospect-intelligence?ids=','/api/workspace/ad-opportunities/search','/api/workspace/proposals/'+ '8c863dc7-e175-4616-8a59-3875031f3701']){
   const res=await request.get(path)
   expect(res.status()).toBe(401)
 }
 for(const action of ['search','save']){
   const res=await request.post('/api/workspace/ad-opportunities/'+action,{data:{}})
   expect(res.status()).toBe(401)
 }
})

test("a client can confirm a reviewed service package and open its external deposit link",async({page})=>{
  const token="q".repeat(43),version="8".repeat(32),events:string[]=[];
  const offer={revision:version,decision:null,packageName:null,depositUrl:null,
    offer:{title:"Service proposal",currency:"USD",price:null,timeline:"Two weeks",terms:"Delivery after scope approval.",
      packages:[{name:"Good",scope:"Repair the inquiry form",price:500}],sections:[{key:"pricing",title:"Investment",body:"A fixed fee."}]}};
  await page.route("**/api/p/"+token,r=>{
    if(r.request().method()==="POST"){events.push(r.request().postDataJSON().event);return r.fulfill({json:{data:{recorded:true}}});}
    return r.fulfill({json:{data:{proposal:{title:"Service proposal",currency:"USD"},sections:[{key:"pricing",title:"Investment",body:"A fixed fee.",enabled:true}],offer}}});
  });
  await page.route("**/api/sales/response/"+token,r=>{
    expect(r.request().postDataJSON()).toEqual({revision:version,decision:"accepted",packageName:"Good",confirmed:true});
    return r.fulfill({json:{data:{...offer,decision:"accepted",packageName:"Good",depositUrl:"https://agency.example/checkout"}}});
  });
  await page.goto("/p/"+token);
  await page.getByRole("button",{name:"Decline",exact:true}).click();
  const accept=page.getByRole("button",{name:"Accept proposal"});
  await expect(accept).toBeDisabled();
  await expect(page.getByRole("link",{name:"Open agency deposit checkout"})).toHaveCount(0);
  await page.getByRole("radio",{name:/Good/}).check();
  await accept.click();
  await page.getByRole("button",{name:"Confirm acceptance"}).click();
  await expect(page.getByRole("link",{name:"Open agency deposit checkout"})).toHaveAttribute("href","https://agency.example/checkout");
  expect(events).toEqual([]);
});


