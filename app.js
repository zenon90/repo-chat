import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  push,
  update,
  remove,
  onValue,
  onDisconnect,
  serverTimestamp,
  get
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyA5A1Rmft-3Mv_eQOA6yRxJLUum9NzeF1E",
  authDomain: "zeus-chat-90.firebaseapp.com",
  databaseURL: "https://zeus-chat-90-default-rtdb.firebaseio.com",
  projectId: "zeus-chat-90",
  storageBucket: "zeus-chat-90.firebasestorage.app",
  messagingSenderId: "83531740657",
  appId: "1:83531740657:web:52380a1e0413b801b04050",
  measurementId: "G-SCQK5VZRB2"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const provider = new GoogleAuthProvider();

// عناصر الواجهة
const authScreen = document.getElementById("auth-screen");
const chatApp = document.getElementById("chat-app");
const googleLoginBtn = document.getElementById("google-login-btn");
const authError = document.getElementById("auth-error");

const myAvatar = document.getElementById("my-avatar");
const myName = document.getElementById("my-name");
const logoutBtn = document.getElementById("logout-btn");
const adminBtn = document.getElementById("admin-btn");

const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebar-overlay");
const menuToggle = document.getElementById("menu-toggle");

const publicChatItem = document.getElementById("public-chat-item");
const onlineCountEl = document.getElementById("online-count");
const usersListEl = document.getElementById("users-list");

const currentChatTitle = document.getElementById("current-chat-title");
const currentChatStatus = document.getElementById("current-chat-status");
const messagesContainer = document.getElementById("messages-container");

const messageForm = document.getElementById("message-form");
const messageInput = document.getElementById("message-input");
const mediaInput = document.getElementById("media-input");
const viewOnceBtn = document.getElementById("view-once-btn");

const replyPreview = document.getElementById("reply-preview");
const replySender = document.getElementById("reply-sender");
const replyText = document.getElementById("reply-text");
const cancelReplyBtn = document.getElementById("cancel-reply-btn");

const forwardModal = document.getElementById("forward-modal");
const forwardTargets = document.getElementById("forward-targets");
const closeForwardBtn = document.getElementById("close-forward-btn");

const mediaModal = document.getElementById("media-modal");
const mediaModalBody = document.getElementById("media-modal-body");
const downloadMediaBtn = document.getElementById("download-media-btn");
const closeMediaBtn = document.getElementById("close-media-btn");

const adminModal = document.getElementById("admin-modal");
const closeAdminBtn = document.getElementById("close-admin-btn");
const clearPublicBtn = document.getElementById("clear-public-btn");
const adminUsersList = document.getElementById("admin-users-list");

let currentUser = null;
let allUsers = {};
let activeChat = { type: "public", id: "public", name: "الجروب العام" };
let replyContext = null;
let forwardMessageData = null;
let isViewOnce = false;
let messagesUnsubscribe = null;

// تسجيل الدخول بجوجل فقط
googleLoginBtn.addEventListener("click", async () => {
  authError.classList.add("hidden");
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
    } else {
      authError.textContent = "تعذر تسجيل الدخول: " + err.message;
      authError.classList.remove("hidden");
    }
  }
});

getRedirectResult(auth).catch((err) => {
  authError.textContent = "خطأ في تسجيل الدخول: " + err.message;
  authError.classList.remove("hidden");
});

logoutBtn.addEventListener("click", async () => {
  if (currentUser) {
    await update(ref(db, `users/${currentUser.uid}`), {
      online: false,
      lastSeen: serverTimestamp()
    });
  }
  await signOut(auth);
});

// مراقبة حالة المصادقة
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentUser = null;
    authScreen.classList.remove("hidden");
    chatApp.classList.add("hidden");
    return;
  }

  currentUser = user;
  authScreen.classList.add("hidden");
  chatApp.classList.remove("hidden");

  const defaultAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName || "User")}&background=7c4dff&color=fff`;
  myName.textContent = user.displayName || user.email;
  myAvatar.src = user.photoURL || defaultAvatar;

  await setupUserPresence(user, defaultAvatar);
  listenToUsers();
  openPublicChat();
});

// نظام متصل الآن وآخر ظهور
async function setupUserPresence(user, defaultAvatar) {
  const userRef = ref(db, `users/${user.uid}`);
  const adminRef = ref(db, "config/adminUid");

  const adminSnap = await get(adminRef);
  if (!adminSnap.exists()) {
    await set(adminRef, user.uid);
    adminBtn.classList.remove("hidden");
  } else if (adminSnap.val() === user.uid) {
    adminBtn.classList.remove("hidden");
  }

  await update(userRef, {
    uid: user.uid,
    name: user.displayName || user.email.split("@")[0],
    email: user.email,
    photoURL: user.photoURL || defaultAvatar,
    online: true,
    lastSeen: serverTimestamp()
  });

  const connectedRef = ref(db, ".info/connected");
  onValue(connectedRef, (snap) => {
    if (snap.val() === true) {
      onDisconnect(userRef).update({
        online: false,
        lastSeen: serverTimestamp()
      });
      update(userRef, {
        online: true,
        lastSeen: serverTimestamp()
      });
    }
  });
}

function formatLastSeen(timestamp) {
  if (!timestamp) return "غير متصل";
  const date = new Date(timestamp);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const timeStr = date.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  if (isToday) return `آخر ظهور: اليوم الساعة ${timeStr}`;
  const dateStr = date.toLocaleDateString("ar-EG", { month: "short", day: "numeric" });
  return `آخر ظهور: ${dateStr} الساعة ${timeStr}`;
}

function listenToUsers() {
  onValue(ref(db, "users"), (snapshot) => {
    allUsers = snapshot.val() || {};
    renderUsersList();
    updateHeaderStatus();
  });
}

function renderUsersList() {
  usersListEl.innerHTML = "";
  let onlineCounter = 0;

  Object.values(allUsers).forEach((u) => {
    if (u.online) onlineCounter++;
    if (u.uid === currentUser.uid) return;

    const item = document.createElement("div");
    item.className = `chat-item ${activeChat.type === "private" && activeChat.uid === u.uid ? "active" : ""}`;
    const statusText = u.online ? "متصل الآن" : formatLastSeen(u.lastSeen);

    item.innerHTML = `
      <div class="avatar-wrapper">
        <img src="${u.photoURL}" class="avatar" alt="${u.name}" />
        <span class="status-dot ${u.online ? "online" : ""}"></span>
      </div>
      <div class="chat-item-info">
        <div class="chat-item-title">${u.name}</div>
        <div class="chat-item-sub ${u.online ? "is-online" : ""}">${statusText}</div>
      </div>
    `;

    item.addEventListener("click", () => {
      openPrivateChat(u);
      closeMobileSidebar();
    });

    usersListEl.appendChild(item);
  });

  onlineCountEl.textContent = `${onlineCounter} متصل الآن`;
}

function updateHeaderStatus() {
  if (activeChat.type === "public") {
    const count = Object.values(allUsers).filter((u) => u.online).length;
    currentChatStatus.textContent = `${count} متصل الآن في الجروب`;
    currentChatStatus.className = "chat-header-status is-online";
  } else if (activeChat.uid && allUsers[activeChat.uid]) {
    const target = allUsers[activeChat.uid];
    currentChatStatus.textContent = target.online ? "متصل الآن" : formatLastSeen(target.lastSeen);
    currentChatStatus.className = `chat-header-status ${target.online ? "is-online" : ""}`;
  }
}

function getPrivateChatId(uid1, uid2) {
  return [uid1, uid2].sort().join("_");
}

function openPublicChat() {
  activeChat = { type: "public", id: "public", name: "الجروب العام" };
  publicChatItem.classList.add("active");
  currentChatTitle.textContent = "الجروب العام";
  renderUsersList();
  updateHeaderStatus();
  subscribeToMessages("messages/public");
}

function openPrivateChat(user) {
  const chatId = getPrivateChatId(currentUser.uid, user.uid);
  activeChat = { type: "private", id: chatId, uid: user.uid, name: user.name };
  publicChatItem.classList.remove("active");
  currentChatTitle.textContent = user.name;
  renderUsersList();
  updateHeaderStatus();
  subscribeToMessages(`messages/private/${chatId}`);
}

publicChatItem.addEventListener("click", () => {
  openPublicChat();
  closeMobileSidebar();
});

function subscribeToMessages(path) {
  if (messagesUnsubscribe) messagesUnsubscribe();
  messagesContainer.innerHTML = "";

  const msgRef = ref(db, path);
  messagesUnsubscribe = onValue(msgRef, (snapshot) => {
    messagesContainer.innerHTML = "";
    const data = snapshot.val() || {};
    Object.entries(data).forEach(([key, msg]) => {
      renderMessage(key, msg, path);
    });
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  });
}

function renderMessage(key, msg, path) {
  const isMine = msg.senderId === currentUser.uid;
  const bubble = document.createElement("div");
  bubble.className = `message-bubble ${isMine ? "mine" : ""}`;

  let replyHtml = "";
  if (msg.replyTo) {
    replyHtml = `<div class="msg-reply-box"><strong>${msg.replyTo.senderName}:</strong> ${msg.replyTo.text}</div>`;
  }

  let mediaHtml = "";
  if (msg.mediaUrl) {
    if (msg.viewOnce) {
      if (msg.viewedBy && msg.viewedBy[currentUser.uid]) {
        mediaHtml = `<div class="view-once-pill">🚫 تم فتح الوسائط</div>`;
      } else {
        mediaHtml = `<div class="view-once-pill open-once-btn">1️⃣ عرض لمرة واحدة</div>`;
      }
    } else if (msg.mediaType === "video") {
      mediaHtml = `<video src="${msg.mediaUrl}" controls class="msg-media"></video>`;
    } else {
      mediaHtml = `<img src="${msg.mediaUrl}" class="msg-media open-media-btn" alt="صورة" />`;
    }
  }

  const time = msg.timestamp
    ? new Date(msg.timestamp).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
    : "";

  bubble.innerHTML = `
    <div class="msg-sender">${msg.senderName}</div>
    ${replyHtml}
    ${msg.text ? `<div class="msg-text">${msg.text}</div>` : ""}
    ${mediaHtml}
    <div class="msg-footer">
      <div class="msg-actions">
        <button class="msg-action-btn reply-btn" type="button">رد</button>
        <button class="msg-action-btn forward-btn" type="button">توجيه</button>
        ${isMine ? `<button class="msg-action-btn delete-btn" type="button">حذف</button>` : ""}
      </div>
      <span>${time}</span>
    </div>
  `;

  bubble.querySelector(".reply-btn").addEventListener("click", () => {
    replyContext = {
      senderName: msg.senderName,
      text: msg.text || "وسائط مرفقة"
    };
    replySender.textContent = `الرد على ${replyContext.senderName}`;
    replyText.textContent = replyContext.text;
    replyPreview.classList.remove("hidden");
    messageInput.focus();
  });

  bubble.querySelector(".forward-btn").addEventListener("click", () => {
    openForwardModal(msg);
  });

  const deleteBtn = bubble.querySelector(".delete-btn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", () => {
      remove(ref(db, `${path}/${key}`));
    });
  }

  const openMediaBtn = bubble.querySelector(".open-media-btn");
  if (openMediaBtn) {
    openMediaBtn.addEventListener("click", () => openMediaViewer(msg.mediaUrl, "image"));
  }

  const openOnceBtn = bubble.querySelector(".open-once-btn");
  if (openOnceBtn) {
    openOnceBtn.addEventListener("click", async () => {
      openMediaViewer(msg.mediaUrl, msg.mediaType);
      await update(ref(db, `${path}/${key}/viewedBy`), {
        [currentUser.uid]: true
      });
    });
  }

  messagesContainer.appendChild(bubble);
}

// إرسال الرسائل والملفات
viewOnceBtn.addEventListener("click", () => {
  isViewOnce = !isViewOnce;
  viewOnceBtn.classList.toggle("active", isViewOnce);
});

cancelReplyBtn.addEventListener("click", () => {
  replyContext = null;
  replyPreview.classList.add("hidden");
});

messageForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  const file = mediaInput.files[0];

  if (!text && !file) return;

  let mediaUrl = null;
  let mediaType = null;

  if (file) {
    mediaType = file.type.startsWith("video") ? "video" : "image";
    mediaUrl = await readFileAsDataURL(file);
  }

  const targetPath =
    activeChat.type === "public"
      ? "messages/public"
      : `messages/private/${activeChat.id}`;

  await push(ref(db, targetPath), {
    senderId: currentUser.uid,
    senderName: currentUser.displayName || currentUser.email.split("@")[0],
    text,
    mediaUrl,
    mediaType,
    viewOnce: Boolean(file && isViewOnce),
    replyTo: replyContext,
    timestamp: serverTimestamp()
  });

  messageInput.value = "";
  mediaInput.value = "";
  replyContext = null;
  isViewOnce = false;
  viewOnceBtn.classList.remove("active");
  replyPreview.classList.add("hidden");
});

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// إعادة التوجيه
function openForwardModal(msg) {
  forwardMessageData = msg;
  forwardTargets.innerHTML = "";

  const publicBtn = document.createElement("button");
  publicBtn.className = "chat-item";
  publicBtn.textContent = "🌐 الجروب العام";
  publicBtn.addEventListener("click", () => sendForward("messages/public"));
  forwardTargets.appendChild(publicBtn);

  Object.values(allUsers).forEach((u) => {
    if (u.uid === currentUser.uid) return;
    const btn = document.createElement("button");
    btn.className = "chat-item";
    btn.textContent = `👤 ${u.name}`;
    btn.addEventListener("click", () => {
      const chatId = getPrivateChatId(currentUser.uid, u.uid);
      sendForward(`messages/private/${chatId}`);
    });
    forwardTargets.appendChild(btn);
  });

  forwardModal.classList.remove("hidden");
}

async function sendForward(path) {
  if (!forwardMessageData) return;
  await push(ref(db, path), {
    senderId: currentUser.uid,
    senderName: currentUser.displayName || currentUser.email.split("@")[0],
    text: forwardMessageData.text || "",
    mediaUrl: forwardMessageData.mediaUrl || null,
    mediaType: forwardMessageData.mediaType || null,
    timestamp: serverTimestamp()
  });
  forwardModal.classList.add("hidden");
  forwardMessageData = null;
}

closeForwardBtn.addEventListener("click", () => forwardModal.classList.add("hidden"));

// عارض الوسائط
function openMediaViewer(url, type) {
  mediaModalBody.innerHTML =
    type === "video"
      ? `<video src="${url}" controls autoplay></video>`
      : `<img src="${url}" alt="معاينة" />`;
  downloadMediaBtn.href = url;
  mediaModal.classList.remove("hidden");
}

closeMediaBtn.addEventListener("click", () => {
  mediaModal.classList.add("hidden");
  mediaModalBody.innerHTML = "";
});

// لوحة تحكم المطور
adminBtn.addEventListener("click", () => {
  adminUsersList.innerHTML = "";
  Object.values(allUsers).forEach((u) => {
    const row = document.createElement("div");
    row.className = "chat-item";
    row.innerHTML = `<span>${u.name} (${u.email})</span>`;
    adminUsersList.appendChild(row);
  });
  adminModal.classList.remove("hidden");
});

closeAdminBtn.addEventListener("click", () => adminModal.classList.add("hidden"));

clearPublicBtn.addEventListener("click", async () => {
  await remove(ref(db, "messages/public"));
  adminModal.classList.add("hidden");
});

// القائمة الجانبية للهواتف
menuToggle.addEventListener("click", () => {
  sidebar.classList.add("open");
  sidebarOverlay.classList.remove("hidden");
});

function closeMobileSidebar() {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.add("hidden");
}

sidebarOverlay.addEventListener("click", closeMobileSidebar);
