import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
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
  serverTimestamp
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

// ضع بريد المطور هنا لتفعيل زر لوحة التحكم
const DEV_EMAIL = "zenon90@gmail.com";

let currentUser = null;
let allUsers = {};
let activeChat = { type: "group", id: "group", name: "الجروب العام" };
let messagesUnsubscribe = null;
let replyContext = null;
let pendingMedia = null;
let forwardMessageData = null;

// عناصر DOM
const authScreen = document.getElementById("authScreen");
const appScreen = document.getElementById("appScreen");
const authError = document.getElementById("authError");
const displayNameInput = document.getElementById("displayNameInput");
const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");
const loginBtn = document.getElementById("loginBtn");
const registerBtn = document.getElementById("registerBtn");

const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const menuToggleBtn = document.getElementById("menuToggleBtn");
const logoutBtn = document.getElementById("logoutBtn");
const devPanelBtn = document.getElementById("devPanelBtn");

const myAvatar = document.getElementById("myAvatar");
const myNameDisplay = document.getElementById("myNameDisplay");
const myStatusText = document.getElementById("myStatusText");

const groupChatItem = document.getElementById("groupChatItem");
const onlineCountBadge = document.getElementById("onlineCountBadge");
const usersCount = document.getElementById("usersCount");
const usersList = document.getElementById("usersList");

const activeChatAvatar = document.getElementById("activeChatAvatar");
const activeChatDot = document.getElementById("activeChatDot");
const activeChatTitle = document.getElementById("activeChatTitle");
const activeChatSubtitle = document.getElementById("activeChatSubtitle");
const messagesContainer = document.getElementById("messagesContainer");

const replyBar = document.getElementById("replyBar");
const replyToName = document.getElementById("replyToName");
const replyToText = document.getElementById("replyToText");
const cancelReplyBtn = document.getElementById("cancelReplyBtn");

const mediaInput = document.getElementById("mediaInput");
const attachBtn = document.getElementById("attachBtn");
const mediaPreviewBar = document.getElementById("mediaPreviewBar");
const mediaPreviewName = document.getElementById("mediaPreviewName");
const viewOnceCheckbox = document.getElementById("viewOnceCheckbox");
const cancelMediaBtn = document.getElementById("cancelMediaBtn");

const messageInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");

const forwardModal = document.getElementById("forwardModal");
const closeForwardModalBtn = document.getElementById("closeForwardModalBtn");
const forwardTargetsList = document.getElementById("forwardTargetsList");

const mediaViewerModal = document.getElementById("mediaViewerModal");
const mediaViewerTitle = document.getElementById("mediaViewerTitle");
const mediaViewerBody = document.getElementById("mediaViewerBody");
const downloadMediaLink = document.getElementById("downloadMediaLink");
const closeMediaViewerBtn = document.getElementById("closeMediaViewerBtn");

const devModal = document.getElementById("devModal");
const closeDevModalBtn = document.getElementById("closeDevModalBtn");
const clearGroupChatBtn = document.getElementById("clearGroupChatBtn");

// تنسيق وقت آخر ظهور
function formatLastSeen(timestamp) {
  if (!timestamp) return "غير متصل";
  const date = new Date(timestamp);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const timeStr = date.toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit"
  });

  if (isToday) {
    return `آخر ظهور: اليوم الساعة ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString("ar-EG", {
    month: "short",
    day: "numeric"
  });
  return `آخر ظهور: ${dateStr} الساعة ${timeStr}`;
}

function showAuthError(msg) {
  authError.textContent = msg;
  authError.classList.remove("hidden");
}

function clearAuthError() {
  authError.textContent = "";
  authError.classList.add("hidden");
}

function translateFirebaseError(code) {
  switch (code) {
    case "auth/invalid-email":
      return "صيغة البريد الإلكتروني غير صحيحة.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    case "auth/email-already-in-use":
      return "هذا البريد الإلكتروني مسجل بالفعل.";
    case "auth/weak-password":
      return "كلمة المرور يجب أن تكون 6 أحرف على الأقل.";
    default:
      return "حدث خطأ أثناء الاتصال: " + code;
  }
}

// تسجيل الدخول
loginBtn.addEventListener("click", async () => {
  clearAuthError();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !password) {
    showAuthError("يرجى إدخال البريد الإلكتروني وكلمة المرور.");
    return;
  }

  loginBtn.disabled = true;
  loginBtn.textContent = "جاري الدخول...";
  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    showAuthError(translateFirebaseError(err.code));
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = "تسجيل الدخول";
  }
});

// إنشاء حساب جديد
registerBtn.addEventListener("click", async () => {
  clearAuthError();
  const name = displayNameInput.value.trim();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!name) {
    showAuthError("يرجى كتابة الاسم المستعار لإنشاء الحساب.");
    return;
  }
  if (!email || !password) {
    showAuthError("يرجى إدخال البريد الإلكتروني وكلمة المرور.");
    return;
  }

  registerBtn.disabled = true;
  registerBtn.textContent = "جاري الإنشاء...";
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });
    await set(ref(db, `users/${cred.user.uid}`), {
      uid: cred.user.uid,
      name: name,
      email: email,
      online: true,
      lastSeen: serverTimestamp()
    });
  } catch (err) {
    showAuthError(translateFirebaseError(err.code));
  } finally {
    registerBtn.disabled = false;
    registerBtn.textContent = "إنشاء حساب جديد";
  }
});

// تسجيل الخروج
logoutBtn.addEventListener("click", async () => {
  if (currentUser) {
    try {
      await update(ref(db, `users/${currentUser.uid}`), {
        online: false,
        lastSeen: serverTimestamp()
      });
    } catch (_) {}
  }
  await signOut(auth);
});

// نظام الاتصال اللحظي (Presence System)
function setupPresence(user) {
  const userStatusRef = ref(db, `users/${user.uid}`);
  const connectedRef = ref(db, ".info/connected");

  const fallbackName =
    user.displayName || (user.email ? user.email.split("@")[0] : "مستخدم");

  onValue(connectedRef, (snap) => {
    if (snap.val() === true) {
      // ضبط حالة الانفصال التلقائي عند إغلاق الصفحة أو انقطاع الإنترنت
      onDisconnect(userStatusRef)
        .update({
          online: false,
          lastSeen: serverTimestamp()
        })
        .then(() => {
          // تحديث الحالة الحالية إلى متصل الآن مع ضمان وجود بيانات المستخدم
          update(userStatusRef, {
            uid: user.uid,
            name: fallbackName,
            email: user.email || "",
            online: true,
            lastSeen: serverTimestamp()
          });
        });

      myStatusText.textContent = "متصل الآن";
      myStatusText.classList.add("online-text");
    } else {
      myStatusText.textContent = "جاري إعادة الاتصال...";
      myStatusText.classList.remove("online-text");
    }
  });
}

// مراقبة حالة المصادقة
onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    const displayName =
      user.displayName || (user.email ? user.email.split("@")[0] : "مستخدم");

    myNameDisplay.textContent = displayName;
    myAvatar.textContent = displayName.charAt(0).toUpperCase();

    if (user.email && user.email.toLowerCase() === DEV_EMAIL.toLowerCase()) {
      devPanelBtn.classList.remove("hidden");
    } else {
      devPanelBtn.classList.add("hidden");
    }

    authScreen.classList.add("hidden");
    appScreen.classList.remove("hidden");

    setupPresence(user);
    listenToUsers();
    switchToGroupChat();
  } else {
    currentUser = null;
    if (messagesUnsubscribe) {
      messagesUnsubscribe();
      messagesUnsubscribe = null;
    }
    appScreen.classList.add("hidden");
    authScreen.classList.remove("hidden");
  }
});

// الاستماع لقائمة الأعضاء وحالتهم اللحظية
function listenToUsers() {
  const usersRef = ref(db, "users");
  onValue(usersRef, (snapshot) => {
    allUsers = snapshot.val() || {};
    renderUsersList();
    updateActiveHeaderStatus();
  });
}

function renderUsersList() {
  usersList.innerHTML = "";
  const entries = Object.values(allUsers);
  let onlineCount = 0;

  entries.forEach((u) => {
    if (u.online === true) onlineCount++;
  });

  onlineCountBadge.textContent = `${onlineCount} متصل`;

  const otherUsers = entries.filter((u) => currentUser && u.uid !== currentUser.uid);
  usersCount.textContent = otherUsers.length;

  // ترتيب المتصلين أولاً
  otherUsers.sort((a, b) => (b.online === true ? 1 : 0) - (a.online === true ? 1 : 0));

  otherUsers.forEach((u) => {
    const isOnline = u.online === true;
    const item = document.createElement("div");
    item.className =
      "chat-item" +
      (activeChat.type === "private" && activeChat.id === u.uid ? " active" : "");

    const initial = (u.name || "؟").charAt(0).toUpperCase();
    const statusLabel = isOnline ? "متصل الآن" : formatLastSeen(u.lastSeen);

    item.innerHTML = `
      <div class="avatar-wrapper">
        <div class="avatar">${initial}</div>
        <span class="status-dot ${isOnline ? "online" : ""}"></span>
      </div>
      <div class="chat-item-info">
        <div class="chat-item-top">
          <span class="chat-item-name">${escapeHtml(u.name || "مستخدم")}</span>
        </div>
        <div class="chat-item-sub ${isOnline ? "online-text" : ""}">${statusLabel}</div>
      </div>
    `;

    item.addEventListener("click", () => {
      switchToPrivateChat(u);
      closeSidebarMobile();
    });

    usersList.appendChild(item);
  });
}

function updateActiveHeaderStatus() {
  if (activeChat.type === "group") {
    const onlineCount = Object.values(allUsers).filter((u) => u.online === true).length;
    activeChatDot.classList.add("hidden");
    activeChatSubtitle.textContent = `${onlineCount} متصل الآن في الجروب`;
    activeChatSubtitle.className = "chat-header-status online-text";
  } else if (activeChat.type === "private") {
    const target = allUsers[activeChat.id];
    const isOnline = target && target.online === true;
    activeChatDot.classList.remove("hidden");
    if (isOnline) {
      activeChatDot.classList.add("online");
      activeChatSubtitle.textContent = "متصل الآن";
      activeChatSubtitle.className = "chat-header-status online-text";
    } else {
      activeChatDot.classList.remove("online");
      activeChatSubtitle.textContent = formatLastSeen(target ? target.lastSeen : null);
      activeChatSubtitle.className = "chat-header-status";
    }
  }
}

function getPrivateChatId(uid1, uid2) {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

function switchToGroupChat() {
  activeChat = { type: "group", id: "group", name: "الجروب العام" };
  groupChatItem.classList.add("active");
  renderUsersList();

  activeChatAvatar.textContent = "🌐";
  activeChatAvatar.classList.add("group-avatar");
  activeChatTitle.textContent = "الجروب العام";
  updateActiveHeaderStatus();

  subscribeToMessages("messages/group");
}

function switchToPrivateChat(targetUser) {
  activeChat = {
    type: "private",
    id: targetUser.uid,
    name: targetUser.name || "مستخدم"
  };
  groupChatItem.classList.remove("active");
  renderUsersList();

  activeChatAvatar.textContent = activeChat.name.charAt(0).toUpperCase();
  activeChatAvatar.classList.remove("group-avatar");
  activeChatTitle.textContent = activeChat.name;
  updateActiveHeaderStatus();

  const roomId = getPrivateChatId(currentUser.uid, targetUser.uid);
  subscribeToMessages(`messages/private/${roomId}`);
}

groupChatItem.addEventListener("click", () => {
  switchToGroupChat();
  closeSidebarMobile();
});

// الاستماع للرسائل
function subscribeToMessages(path) {
  if (messagesUnsubscribe) {
    messagesUnsubscribe();
  }
  const msgRef = ref(db, path);
  messagesUnsubscribe = onValue(msgRef, (snapshot) => {
    const data = snapshot.val() || {};
    renderMessages(data, path);
  });
}

function renderMessages(data, path) {
  messagesContainer.innerHTML = "";
  const entries = Object.entries(data);

  entries.forEach(([key, msg]) => {
    const isMine = currentUser && msg.senderId === currentUser.uid;
    const row = document.createElement("div");
    row.className = "message-row" + (isMine ? " mine" : "");

    const timeStr = msg.timestamp
      ? new Date(msg.timestamp).toLocaleTimeString("ar-EG", {
          hour: "2-digit",
          minute: "2-digit"
        })
      : "";

    let replyHtml = "";
    if (msg.replyTo) {
      replyHtml = `
        <div class="reply-quote">
          <span class="reply-quote-name">${escapeHtml(msg.replyTo.senderName)}</span>
          <span>${escapeHtml(msg.replyTo.text || "مرفق")}</span>
        </div>
      `;
    }

    let forwardedHtml = msg.forwarded
      ? `<span class="forwarded-tag">↪ رسالة معاد توجيهها</span>`
      : "";

    let mediaHtml = "";
    if (msg.mediaUrl) {
      if (msg.viewOnce) {
        if (msg.viewedBy && msg.viewedBy[currentUser.uid]) {
          mediaHtml = `<div class="message-text" style="opacity:0.6;">💣 تم فتح الوسائط (عرض لمرة واحدة)</div>`;
        } else {
          mediaHtml = `<button type="button" class="view-once-btn" data-action="view-once">💣 اضغط للعرض لمرة واحدة</button>`;
        }
      } else if (msg.mediaType && msg.mediaType.startsWith("video")) {
        mediaHtml = `<div class="message-media"><video src="${msg.mediaUrl}" controls></video></div>`;
      } else {
        mediaHtml = `<div class="message-media"><img src="${msg.mediaUrl}" alt="صورة" data-action="preview-media" /></div>`;
      }
    }

    row.innerHTML = `
      ${!isMine ? `<div class="message-sender">${escapeHtml(msg.senderName || "عضو")}</div>` : ""}
      <div class="message-bubble">
        ${forwardedHtml}
        ${replyHtml}
        ${mediaHtml}
        ${msg.text ? `<div class="message-text">${escapeHtml(msg.text)}</div>` : ""}
        <div class="message-footer">
          <button type="button" class="msg-action-btn" data-action="reply" title="رد">↩</button>
          <button type="button" class="msg-action-btn" data-action="forward" title="إعادة توجيه">↪</button>
          ${isMine ? `<button type="button" class="msg-action-btn" data-action="delete" title="حذف">🗑</button>` : ""}
          <span>${timeStr}</span>
        </div>
      </div>
    `;

    // ربط أزرار الرسالة
    const replyBtn = row.querySelector('[data-action="reply"]');
    if (replyBtn) {
      replyBtn.addEventListener("click", () => {
        replyContext = {
          senderName: msg.senderName || "عضو",
          text: msg.text || "وسائط"
        };
        replyToName.textContent = replyContext.senderName;
        replyToText.textContent = replyContext.text;
        replyBar.classList.remove("hidden");
        messageInput.focus();
      });
    }

    const forwardBtn = row.querySelector('[data-action="forward"]');
    if (forwardBtn) {
      forwardBtn.addEventListener("click", () => {
        forwardMessageData = {
          text: msg.text || "",
          mediaUrl: msg.viewOnce ? null : msg.mediaUrl || null,
          mediaType: msg.mediaType || null
        };
        openForwardModal();
      });
    }

    const deleteBtn = row.querySelector('[data-action="delete"]');
    if (deleteBtn) {
      deleteBtn.addEventListener("click", async () => {
        await remove(ref(db, `${path}/${key}`));
      });
    }

    const previewImg = row.querySelector('[data-action="preview-media"]');
    if (previewImg) {
      previewImg.addEventListener("click", () => {
        openMediaViewer(msg.mediaUrl, msg.mediaType, false);
      });
    }

    const viewOnceBtn = row.querySelector('[data-action="view-once"]');
    if (viewOnceBtn) {
      viewOnceBtn.addEventListener("click", async () => {
        openMediaViewer(msg.mediaUrl, msg.mediaType, true);
        await update(ref(db, `${path}/${key}/viewedBy`), {
          [currentUser.uid]: true
        });
      });
    }

    messagesContainer.appendChild(row);
  });

  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// إرسال رسالة
async function sendMessage() {
  if (!currentUser) return;
  const text = messageInput.value.trim();
  if (!text && !pendingMedia) return;

  const path =
    activeChat.type === "group"
      ? "messages/group"
      : `messages/private/${getPrivateChatId(currentUser.uid, activeChat.id)}`;

  const senderName =
    currentUser.displayName ||
    (currentUser.email ? currentUser.email.split("@")[0] : "مستخدم");

  const payload = {
    senderId: currentUser.uid,
    senderName: senderName,
    text: text,
    timestamp: serverTimestamp()
  };

  if (replyContext) {
    payload.replyTo = replyContext;
  }

  if (pendingMedia) {
    payload.mediaUrl = pendingMedia.dataUrl;
    payload.mediaType = pendingMedia.type;
    payload.viewOnce = viewOnceCheckbox.checked;
  }

  messageInput.value = "";
  clearReply();
  clearPendingMedia();

  const newMsgRef = push(ref(db, path));
  await set(newMsgRef, payload);
}

sendBtn.addEventListener("click", sendMessage);
messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    sendMessage();
  }
});

// الرد
function clearReply() {
  replyContext = null;
  replyBar.classList.add("hidden");
}
cancelReplyBtn.addEventListener("click", clearReply);

// إرفاق الوسائط
attachBtn.addEventListener("click", () => {
  mediaInput.click();
});

mediaInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 4 * 1024 * 1024) {
    alert("حجم الملف كبير جداً. الحد الأقصى 4 ميجابايت.");
    mediaInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    pendingMedia = {
      name: file.name,
      type: file.type,
      dataUrl: reader.result
    };
    mediaPreviewName.textContent = file.name;
    viewOnceCheckbox.checked = false;
    mediaPreviewBar.classList.remove("hidden");
  };
  reader.readAsDataURL(file);
});

function clearPendingMedia() {
  pendingMedia = null;
  mediaInput.value = "";
  mediaPreviewBar.classList.add("hidden");
}
cancelMediaBtn.addEventListener("click", clearPendingMedia);

// إعادة التوجيه
function openForwardModal() {
  forwardTargetsList.innerHTML = "";

  const groupBtn = document.createElement("button");
  groupBtn.type = "button";
  groupBtn.className = "btn btn-secondary";
  groupBtn.textContent = "🌐 الجروب العام";
  groupBtn.addEventListener("click", () => executeForward("messages/group"));
  forwardTargetsList.appendChild(groupBtn);

  Object.values(allUsers).forEach((u) => {
    if (currentUser && u.uid === currentUser.uid) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary";
    btn.textContent = `👤 ${u.name || "مستخدم"}`;
    btn.addEventListener("click", () => {
      const roomId = getPrivateChatId(currentUser.uid, u.uid);
      executeForward(`messages/private/${roomId}`);
    });
    forwardTargetsList.appendChild(btn);
  });

  forwardModal.classList.remove("hidden");
}

async function executeForward(targetPath) {
  if (!forwardMessageData || !currentUser) return;
  const senderName =
    currentUser.displayName ||
    (currentUser.email ? currentUser.email.split("@")[0] : "مستخدم");

  const payload = {
    senderId: currentUser.uid,
    senderName: senderName,
    text: forwardMessageData.text,
    forwarded: true,
    timestamp: serverTimestamp()
  };
  if (forwardMessageData.mediaUrl) {
    payload.mediaUrl = forwardMessageData.mediaUrl;
    payload.mediaType = forwardMessageData.mediaType;
  }

  await set(push(ref(db, targetPath)), payload);
  forwardModal.classList.add("hidden");
  forwardMessageData = null;
}

closeForwardModalBtn.addEventListener("click", () => {
  forwardModal.classList.add("hidden");
});

// عارض الوسائط
function openMediaViewer(url, type, isViewOnce) {
  mediaViewerBody.innerHTML = "";
  mediaViewerTitle.textContent = isViewOnce ? "عرض لمرة واحدة" : "معاينة الوسائط";

  if (isViewOnce) {
    downloadMediaLink.classList.add("hidden");
  } else {
    downloadMediaLink.classList.remove("hidden");
    downloadMediaLink.href = url;
  }

  if (type && type.startsWith("video")) {
    const video = document.createElement("video");
    video.src = url;
    video.controls = true;
    video.autoplay = true;
    mediaViewerBody.appendChild(video);
  } else {
    const img = document.createElement("img");
    img.src = url;
    mediaViewerBody.appendChild(img);
  }

  mediaViewerModal.classList.remove("hidden");
}

closeMediaViewerBtn.addEventListener("click", () => {
  mediaViewerBody.innerHTML = "";
  mediaViewerModal.classList.add("hidden");
});

// لوحة المطور
devPanelBtn.addEventListener("click", () => {
  devModal.classList.remove("hidden");
});

closeDevModalBtn.addEventListener("click", () => {
  devModal.classList.add("hidden");
});

clearGroupChatBtn.addEventListener("click", async () => {
  if (confirm("هل أنت متأكد من مسح جميع رسائل الجروب العام؟")) {
    await remove(ref(db, "messages/group"));
    devModal.classList.add("hidden");
  }
});

// القائمة الجانبية في الجوال
function closeSidebarMobile() {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.add("hidden");
}

menuToggleBtn.addEventListener("click", () => {
  sidebar.classList.add("open");
  sidebarOverlay.classList.remove("hidden");
});

sidebarOverlay.addEventListener("click", closeSidebarMobile);

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
