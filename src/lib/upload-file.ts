export async function uploadFile(file:File):Promise<string>{
  const form = new FormData();
  form.append("file",file);
  const response=await fetch("/api/media",{method:"POST",body:form});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(file.name+" · "+(data.error??"上传失败"));
  return data.item.url;
}
