import {body,handle,machine} from "@/lib/server/http";
import {claimAudit,deliverAudit} from "@/lib/server/worker-queue";
export const POST=(req:Request,ctx:{params:Promise<{action:string}>})=>handle(async()=>{
  machine(req,"WORKER_API_TOKEN");
  const {action}=await ctx.params;
  if(action==="claim")return Response.json({job:await claimAudit()});
  await deliverAudit(action,await body(req,3*1024*1024));
  return Response.json({ok:true});
});
