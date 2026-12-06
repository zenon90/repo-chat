import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, update, get, push, onValue, query, limitToLast, serverTimestamp, onDisconnect, remove } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

// تحقق من databaseURL من Firebase Console > Realtime Database قبل النشر.
const firebaseConfig = {
  apiKey: "AIzaSyA1Rmft-3Mv_eQOA6yRxJLUum9NzeF1E",
  authDomain: "zeus-chat-90.firebaseapp.com",
  databaseURL: "https://zeus-chat-90-default-rtdb.firebaseio.com",
  projectId: "zeus-chat-90",
  storageBucket: "zeus-chat-90.firebasestorage.app",
  messagingSenderId: "83531740657",
  appId: "1:83531740657:web:52380a1e0413b801b04050",
  measurementId: "G-SCQK5VZRB2"
};
const DEVELOPER_EMAIL = "charlotte.zenitsu@gmail.com";
const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getDatabase(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});
const $ = id => document.getElementById(id);
const state = {user:null,isDeveloper:false,room:"public",otherUser:null,users:{},presence:{},messages:{},reply:null,files:[],recorder:null,chunks:[],recording:false,recordStart:0,recordTimer:null,unsub:[],openedMedia:null};
const emojis = "😀 😁 😂 🤣 😊 😍 🥰 😎 🤔 😢 😭 😡 👍 👎 👏 🙏 ❤️ 💜 💙 🔥 🎉 ✨ 💯 🤝 👀 🚀 ☕ 🌹".split(" ");
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const avatarFallback = name => "https://ui-avatars.com/api/?background=272449&color=fff&name="+encodeURIComponent(name||"Z");
const toast = msg => {$("toast").textContent=msg;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),2800)};
const roomPath = () => state.room==="public"?"rooms/public/messages":"rooms/dm_"+[state.user.uid,state.otherUser].sort().join("_")+"/messages";
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
function stopListeners(){state.unsub.forEach(fn=>fn());state.unsub=[]}
function showApp(){$("login-screen").classList.add("hidden");$("app").classList.remove("hidden")}
function showLogin(){$("app").classList.add("hidden");$("login-screen").classList.remove("hidden")}
function authError(e){return e.code==="auth/unauthorized-domain"?"أضف نطاق التطبيق إلى Authorized domains في Firebase Authentication.":e.code==="auth/operation-not-allowed"?"فعّل Google من Sign-in method في Firebase.":e.message||"تعذر تسجيل الدخول."}
async function login(){
  $("login-error").textContent="";
  try{await signInWithPopup(auth,provider)}
  catch(e){if(isMobile()&&["auth/popup-blocked","auth/popup-closed-by-user","auth/operation-not-supported-in-this-environment"].includes(e.code)){await signInWithRedirect(auth,provider);return}$("login-error").textContent=authError(e)}
}
async function bootstrap(user){
  state.user=user;state.isDeveloper=(user.email||"").toLowerCase()===DEVELOPER_EMAIL;
  const userRef=ref(db,"users/"+user.uid),snap=await get(userRef),old=snap.val()||{};
  if(old.banned===true){await signOut(auth);toast("هذا الحساب محظور.");return}
  await update(userRef,{uid:user.uid,email:user.email||"",name:old.name||user.displayName||"مستخدم جديد",bio:old.bio||"",avatar:old.avatar||user.photoURL||avatarFallback(user.displayName),createdAt:old.createdAt||serverTimestamp()});
  const presenceRef=ref(db,"presence/"+user.uid);
  await set(presenceRef,{state:"online",lastChanged:serverTimestamp()});
  await onDisconnect(presenceRef).set({state:"offline",lastChanged:serverTimestamp()});
  showApp();renderMe();subscribeUsers();openRoom("public");
  state.unsub.push(onValue(ref(db,"users/"+user.uid+"/banned"),async s=>{if(s.val()===true){toast("تم حظر حسابك.");await signOut(auth)}}));
}
function renderMe(){get(ref(db,"users/"+state.user.uid)).then(s=>{const u=s.val()||{};$("me-name").textContent=u.name||state.user.displayName;$("me-avatar").src=u.avatar||avatarFallback(u.name);$("me-role").textContent=state.isDeveloper?"مطور التطبيق":"عضو"})}
function formatTime(ts){if(!ts)return"غير معروف";return new Intl.DateTimeFormat("ar-EG",{dateStyle:"short",timeStyle:"short"}).format(new Date(ts))}
function subscribeUsers(){
  state.unsub.push(onValue(ref(db,"users"),s=>{state.users=s.val()||{};renderUsers()}));
  state.unsub.push(onValue(ref(db,"presence"),s=>{state.presence=s.val()||{};renderUsers()}));
}
function renderUsers(){
  const root=$("users-list");root.innerHTML="";
  Object.entries(state.users).filter(([id,u])=>id!==state.user.uid&&u).sort((a,b)=>(a[1].name||"").localeCompare(b[1].name||"")).forEach(([id,u])=>{
    const online=state.presence[id]?.state==="online",row=document.createElement("div");
    row.className="user-row"+(state.room!=="public"&&state.otherUser===id?" active":"");
    row.innerHTML=`<img class="user-avatar" src="${esc(u.avatar||avatarFallback(u.name))}" alt=""><div class="user-meta"><b>${esc(u.name||"عضو")}</b><small>${u.banned?"محظور":online?"متصل الآن":"آخر ظهور "+formatTime(state.presence[id]?.lastChanged)}</small></div><span class="presence-dot ${online?"online":""}"></span>`;
    row.addEventListener("click",()=>openRoom("dm",id));
    if(state.isDeveloper){const actions=document.createElement("div");actions.className="user-actions";actions.innerHTML=(u.banned?'<button title="إلغاء الحظر">🔓</button>':'<button title="حظر الحساب">🔒</button>')+'<button title="حذف الحساب">🗑️</button>';actions.children[0].onclick=e=>{e.stopPropagation();moderateUser(id,u.banned?"unban":"ban")};actions.children[1].onclick=e=>{e.stopPropagation();moderateUser(id,"delete")};row.append(actions)}
    root.append(row);
  });
}
function openRoom(type,id){
  state.room=type;state.otherUser=id||null;state.reply=null;$("reply-bar").classList.add("hidden");$("public-room").classList.toggle("active",type==="public");
  if(type==="public"){$("room-title").textContent="الجروب العام";$("room-subtitle").textContent="كل الأعضاء • محادثة عامة";$("room-avatar").textContent="◉"}
  else{$("room-title").textContent=state.users[id]?.name||"محادثة خاصة";$("room-subtitle").textContent=state.presence[id]?.state==="online"?"متصل الآن":"محادثة خاصة";$("room-avatar").textContent="✦"}
  if(innerWidth<=760)$("sidebar").classList.remove("open");loadMessages();
}
function loadMessages(){
  stopListeners();state.messages={};$("messages").innerHTML='<div class="empty-state">جارٍ تحميل المحادثة...</div>';
  state.unsub.push(onValue(query(ref(db,roomPath()),limitToLast(150)),s=>{state.messages=s.val()||{};renderMessages()}));
}
function renderMessages(){
  const root=$("messages"),values=Object.entries(state.messages).sort((a,b)=>(a[1].createdAt||0)-(b[1].createdAt||0));root.innerHTML="";
  if(!values.length){root.innerHTML='<div class="empty-state">لا توجد رسائل بعد. كن أول من يبدأ الحديث ✨</div>';return}
  values.forEach(([id,m])=>{
    const mine=m.uid===state.user.uid,author=state.users[m.uid]?.name||m.name||"عضو",el=document.createElement("article");el.className="message"+(mine?" mine":"");
    let html=`<div class="message-top"><b>${esc(author)}</b><time>${formatTime(m.createdAt)}</time></div>`;
    if(m.reply)html+=`<div class="quoted"><b>${esc(m.reply.name)}</b><br>${esc(m.reply.text||"مرفق")}</div>`;
    if(m.text)html+=`<div class="message-text">${esc(m.text)}</div>`;
    if(m.mediaRemoved)html+='<div class="message-text muted">🚫 تم فتح الوسائط (عرض لمرة واحدة)</div>';
    else (m.media||[]).forEach((media,i)=>{
      if(media.viewOnce)html+=`<button class="media-tile" data-open="${id}" data-index="${i}">🔒 فتح وسائط لمرة واحدة</button>`;
      else if(media.type==="image")html+=`<img class="message-media" src="${media.data}" data-open="${id}" data-index="${i}" alt="صورة مرفقة">`;
      else if(media.type==="video")html+=`<video class="message-media" src="${media.data}" controls preload="metadata"></video><div class="message-tools"><a download="${esc(media.name||"video")}" href="${media.data}">⬇ تحميل الفيديو</a></div>`;
      else html+=`<div class="media-tile">🎧 <audio controls src="${media.data}"></audio><a download="${esc(media.name||"voice.webm")}" href="${media.data}">⬇</a></div>`;
    });
    html+=`<div class="message-tools"><button data-reply="${id}">↩ رد</button>${state.isDeveloper?`<button class="delete" data-delete="${id}">🗑️ حذف</button>`:""}</div>`;
    el.innerHTML=html;root.append(el);
  });
  root.querySelectorAll("[data-reply]").forEach(b=>b.onclick=()=>setReply(b.dataset.reply));
  root.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>deleteMessage(b.dataset.delete));
  root.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>openMedia(b.dataset.open,Number(b.dataset.index)));
  root.scrollTop=root.scrollHeight;
}
function setReply(id){const m=state.messages[id];if(!m)return;state.reply={id,name:state.users[m.uid]?.name||m.name||"عضو",text:m.text||"مرفق"};$("reply-author").textContent=state.reply.name;$("reply-text").textContent=state.reply.text;$("reply-bar").classList.remove("hidden");$("message-input").focus()}
async function deleteMessage(id){if(!state.isDeveloper||!confirm("هل تريد حذف هذه الرسالة نهائياً؟"))return;try{await remove(ref(db,roomPath()+"/"+id));toast("تم حذف الرسالة")}catch(e){toast("تعذر الحذف: "+e.message)}}
async function moderateUser(id,action){
  if(!state.isDeveloper||id===state.user.uid)return;
  if(!confirm(action==="delete"?"حذف بيانات الحساب نهائياً؟":action==="ban"?"حظر هذا الحساب؟":"إلغاء حظر هذا الحساب؟"))return;
  try{if(action==="delete")await remove(ref(db,"users/"+id));else await update(ref(db,"users/"+id),{banned:action==="ban"});if(action==="ban")await update(ref(db,"presence/"+id),{state:"offline",lastChanged:serverTimestamp()});toast("تم تنفيذ الإجراء")}
  catch(e){toast("رفضت قواعد قاعدة البيانات العملية: "+e.message)}
}
async function compressImage(file){
  const img=await createImageBitmap(file),scale=Math.min(1,1400/Math.max(img.width,img.height)),canvas=document.createElement("canvas");
  canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/jpeg",.75);
}
function readFile(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)})}
async function addFiles(fileList){
  for(const file of Array.from(fileList||[])){
    if(!file.type.startsWith("image/")&&!file.type.startsWith("video/"))continue;
    if(file.size>3*1024*1024){toast("الحد الأقصى لكل ملف 3MB عند التخزين داخل Realtime Database.");continue}
    try{state.files.push({type:file.type.startsWith("image/")?"image":"video",name:file.name,data:file.type.startsWith("image/")?await compressImage(file):await readFile(file)})}catch{toast("تعذرت قراءة الملف")}
  }renderPreview();
}
function renderPreview(){
  const box=$("attachment-preview"),root=$("preview-items");root.innerHTML="";
  if(!state.files.length){box.classList.add("hidden");$("view-once").checked=false;return}
  box.classList.remove("hidden");
  state.files.forEach((f,i)=>{const item=document.createElement("div");item.className="preview-item";item.innerHTML=f.type==="image"?`<img src="${f.data}" alt="">`:`<video src="${f.data}"></video>`;const x=document.createElement("button");x.textContent="×";x.onclick=()=>{state.files.splice(i,1);renderPreview()};item.append(x);root.append(item)});
}
async function sendMessage(){
  const text=$("message-input").value.trim();if(!text&&!state.files.length)return;
  const media=state.files.map(f=>({...f,viewOnce:$("view-once").checked}));
  const payload={uid:state.user.uid,name:state.users[state.user.uid]?.name||state.user.displayName||"عضو",text,media,createdAt:Date.now(),reply:state.reply?{...state.reply}:null};
  try{await push(ref(db,roomPath()),payload);$("message-input").value="";state.files=[];state.reply=null;$("reply-bar").classList.add("hidden");renderPreview()}
  catch(e){toast("تعذر الإرسال. تحقق من قواعد Firebase وحجم المرفقات.");console.error(e)}
}
function setDownload(media){const a=$("download-media");a.href=media.data;a.download=media.name||"zenon-media";a.classList.remove("hidden")}
async function openMedia(messageId,index){
  const message=state.messages[messageId],media=message?.media?.[index];if(!media)return;state.openedMedia={messageId,index,media};
  const host=$("media-view-content");host.innerHTML="";$("download-media").classList.add("hidden");const once=!!media.viewOnce;
  if(media.type==="image"){
    if(once){const img=new Image();img.onload=()=>{const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext("2d").drawImage(img,0,0);canvas.oncontextmenu=e=>e.preventDefault();host.append(canvas)};img.src=media.data}
    else{const img=document.createElement("img");img.src=media.data;img.alt="صورة";host.append(img);setDownload(media)}
  }else if(media.type==="video"){
    const video=document.createElement("video");video.src=media.data;video.controls=true;video.autoplay=once;host.append(video);if(!once)setDownload(media);else video.addEventListener("ended",closeMedia,{once:true});
  }else{
    const audio=document.createElement("audio");audio.src=media.data;audio.controls=true;audio.autoplay=once;host.append(audio);if(!once)setDownload(media);else audio.addEventListener("ended",closeMedia,{once:true});
  }
  $("media-view-note").textContent=once?"وسائط للعرض مرة واحدة. لا يمكن ضمان منع لقطات الشاشة أو التسجيل الخارجي.":"";$("media-modal").classList.remove("hidden");
}
async function closeMedia(){
  $("media-modal").classList.add("hidden");const opened=state.openedMedia;state.openedMedia=null;if(!opened||!opened.media.viewOnce)return;
  try{await update(ref(db,roomPath()+"/"+opened.messageId),{mediaRemoved:true,media:null})}catch{toast("تعذر تحديث حالة الوسائط.")}
}
async function startRecording(){
  if(state.recording){state.recorder.stop();state.recording=false;clearInterval(state.recordTimer);$("record-btn").classList.remove("recording");$("record-btn").textContent="🎤";$("record-timer").classList.add("hidden");return}
  if(!navigator.mediaDevices?.getUserMedia){toast("التسجيل الصوتي يحتاج HTTPS ومتصفحاً يدعم الميكروفون.");return}
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});state.recorder=new MediaRecorder(stream);state.chunks=[];
    state.recorder.ondataavailable=e=>{if(e.data.size)state.chunks.push(e.data)};
    state.recorder.onstop=async()=>{const blob=new Blob(state.chunks,{type:state.recorder.mimeType||"audio/webm"});stream.getTracks().forEach(t=>t.stop());if(blob.size>3*1024*1024){toast("التسجيل أكبر من 3MB.");return}state.files.push({type:"audio",name:"voice-message.webm",data:await readFile(blob)});renderPreview()};
    state.recorder.start();state.recording=true;state.recordStart=Date.now();$("record-btn").classList.add("recording");$("record-btn").textContent="■";$("record-timer").classList.remove("hidden");
    state.recordTimer=setInterval(()=>{const sec=Math.floor((Date.now()-state.recordStart)/1000);$("record-timer").textContent=String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0")},300);
  }catch{toast("يرجى السماح باستخدام الميكروفون.")}
}
function showProfile(){get(ref(db,"users/"+state.user.uid)).then(s=>{const u=s.val()||{};$("profile-name").value=u.name||"";$("profile-bio").value=u.bio||"";$("profile-avatar").value="";$("profile-modal").classList.remove("hidden")})}
async function saveProfile(e){
  e.preventDefault();$("profile-error").textContent="";
  try{const data={name:$("profile-name").value.trim(),bio:$("profile-bio").value.trim()},file=$("profile-avatar").files[0];if(file){if(file.size>4*1024*1024)throw new Error("حجم الصورة يجب ألا يتجاوز 4MB");data.avatar=await compressImage(file)}if(!data.name)throw new Error("الاسم مطلوب");await update(ref(db,"users/"+state.user.uid),data);$("profile-modal").classList.add("hidden");renderMe();toast("تم تحديث الملف الشخصي")}
  catch(e){$("profile-error").textContent=e.message}
}
function init(){
  $("google-login").onclick=login;$("send-btn").onclick=sendMessage;
  $("message-input").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage()}});
  $("file-input").onchange=e=>{addFiles(e.target.files);e.target.value=""};$("clear-attachments").onclick=()=>{state.files=[];renderPreview()};
  $("record-btn").onclick=startRecording;$("public-room").onclick=()=>openRoom("public");$("refresh-users").onclick=renderUsers;
  ["header-edit-profile","side-edit-profile","side-edit-profile-bottom"].forEach(id=>$(id).onclick=showProfile);
  $("profile-form").onsubmit=saveProfile;$("cancel-reply").onclick=()=>{state.reply=null;$("reply-bar").classList.add("hidden")};
  $("logout-btn").onclick=()=>signOut(auth);$("open-sidebar").onclick=()=>$("sidebar").classList.add("open");$("close-sidebar").onclick=()=>$("sidebar").classList.remove("open");
  $("emoji-btn").onclick=()=>$("emoji-picker").classList.toggle("hidden");$("emoji-picker").innerHTML=emojis.map(e=>`<button type="button">${e}</button>`).join("");
  $("emoji-picker").querySelectorAll("button").forEach(b=>b.onclick=()=>{$("message-input").value += b.textContent;$("emoji-picker").classList.add("hidden");$("message-input").focus()});
  $("close-media").onclick=closeMedia;document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$(b.dataset.close).classList.add("hidden"));
  $("media-modal").addEventListener("click",e=>{if(e.target===$("media-modal"))closeMedia()});
  getRedirectResult(auth).catch(e=>$("login-error").textContent=authError(e));
  onAuthStateChanged(auth,async user=>{if(user){try{await bootstrap(user)}catch(e){console.error(e);$("login-error").textContent="تعذر الاتصال بقاعدة البيانات: "+e.message}}else{stopListeners();state.user=null;showLogin()}});
}
init();
