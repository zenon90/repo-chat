// إعدادات Firebase الخاصة بمشروعك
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

// تهيئة Firebase
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.database();

// المتغيرات العامة
let currentUser = null;
let currentUserData = null;
let currentChatId = "global";
let currentChatUser = null;
let messagesListener = null;
let usersCache = {};
let replyToMessage = null;
let forwardMessageData = null;
let isViewOnceMode = false;

// عناصر الواجهة
const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const authError = document.getElementById("auth-error");

// تنسيق وقت آخر ظهور
function formatLastSeen(timestamp) {
  if (!timestamp) return "غير متصل";
  const date = new Date(timestamp);
  const now = new Date();
  const timeStr = date.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

  const isToday = date.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = date.toDateString() === yesterday.toDateString();

  if (isToday) return `آخر ظهور اليوم الساعة ${timeStr}`;
  if (isYesterday) return `آخر ظهور أمس الساعة ${timeStr}`;
  return `آخر ظهور ${date.toLocaleDateString("ar-EG")} الساعة ${timeStr}`;
}

// توليد صورة رمزية افتراضية
function getDefaultAvatar(name) {
  const letter = (name || "U").charAt(0).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#3b82f6"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="white" font-size="45" font-family="Arial">${letter}</text></svg>`;
  return "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
}

// 1. نظام تسجيل الدخول وإنشاء الحساب
document.getElementById("btn-login").addEventListener("click", async () => {
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value.trim();
  authError.textContent = "";
  if (!email || !password) {
    authError.textContent = "يرجى إدخال البريد الإلكتروني وكلمة المرور.";
    return;
  }
  try {
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    await auth.signInWithEmailAndPassword(email, password);
  } catch (err) {
    authError.textContent = "خطأ في تسجيل الدخول: " + err.message;
  }
});

document.getElementById("btn-register").addEventListener("click", async () => {
  const name = document.getElementById("auth-name").value.trim();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value.trim();
  authError.textContent = "";
  if (!name || !email || !password) {
    authError.textContent = "يرجى إدخال الاسم والبريد الإلكتروني وكلمة المرور.";
    return;
  }
  try {
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    const avatar = getDefaultAvatar(name);
    await cred.user.updateProfile({ displayName: name, photoURL: avatar });
    await db.ref(`users/${cred.user.uid}`).set({
      uid: cred.user.uid,
      name: name,
      email: email,
      avatar: avatar,
      online: true,
      lastSeen: firebase.database.ServerValue.TIMESTAMP
    });
  } catch (err) {
    authError.textContent = "خطأ في إنشاء الحساب: " + err.message;
  }
});

document.getElementById("btn-logout").addEventListener("click", async () => {
  if (currentUser) {
    await db.ref(`users/${currentUser.uid}`).update({
      online: false,
      lastSeen: firebase.database.ServerValue.TIMESTAMP
    });
  }
  await auth.signOut();
});

// 2. مراقبة حالة المصادقة ونظام متصل الآن / آخر ظهور اللحظي
auth.onAuthStateChanged(async (user) => {
  if (!user) {
    currentUser = null;
    authScreen.classList.remove("hidden");
    appScreen.classList.add("hidden");
    return;
  }

  currentUser = user;
  authScreen.classList.add("hidden");
  appScreen.classList.remove("hidden");

  const userRef = db.ref(`users/${user.uid}`);
  const snap = await userRef.once("value");
  const displayName = user.displayName || user.email.split("@")[0];
  const avatar = user.photoURL || getDefaultAvatar(displayName);

  if (!snap.exists()) {
    currentUserData = {
      uid: user.uid,
      name: displayName,
      email: user.email,
      avatar: avatar,
      online: true,
      lastSeen: firebase.database.ServerValue.TIMESTAMP
    };
    await userRef.set(currentUserData);
  } else {
    currentUserData = snap.val();
  }

  document.getElementById("my-name").textContent = currentUserData.name || displayName;
  document.getElementById("my-avatar").src = currentUserData.avatar || avatar;

  // إظهار زر لوحة المطور للمسؤول
  if (user.email === "zeus@admin.com" || currentUserData.isAdmin) {
    document.getElementById("btn-admin-panel").classList.remove("hidden");
  }

  // نظام Presence اللحظي (متصل الآن / آخر ظهور)
  const connectedRef = db.ref(".info/connected");
  connectedRef.on("value", (connectedSnap) => {
    if (connectedSnap.val() === true) {
      userRef.onDisconnect().update({
        online: false,
        lastSeen: firebase.database.ServerValue.TIMESTAMP
      });
      userRef.update({
        online: true,
        lastSeen: firebase.database.ServerValue.TIMESTAMP
      });
    }
  });

  // تحميل الأعضاء وفتح الجروب العام تلقائياً
  listenToUsers();
  openChat("global", null);
});

// 3. الاستماع لقائمة الأعضاء وتحديث حالة الاتصال وآخر ظهور لحظياً
function listenToUsers() {
  db.ref("users").on("value", (snapshot) => {
    const usersListEl = document.getElementById("users-list");
    usersListEl.innerHTML = "";
    usersCache = {};
    let onlineCount = 0;

    snapshot.forEach((child) => {
      const u = child.val();
      usersCache[u.uid] = u;
      if (u.online) onlineCount++;

      // تحديث الهيدر إذا كنا في محادثة خاصة مع هذا الشخص
      if (currentChatUser && currentChatUser.uid === u.uid) {
        currentChatUser = u;
        updateChatHeaderStatus(u);
      }

      if (u.uid === currentUser.uid) return;

      const item = document.createElement("div");
      item.className = "chat-item" + (currentChatUser && currentChatUser.uid === u.uid ? " active" : "");
      const statusText = u.online ? "متصل الآن" : formatLastSeen(u.lastSeen);
      const statusClass = u.online ? "online-text" : "offline-text";

      item.innerHTML = `
        <div class="avatar-wrapper">
          <img src="${u.avatar || getDefaultAvatar(u.name)}" alt="${u.name}" />
          <span class="status-dot ${u.online ? "online" : ""}"></span>
        </div>
        <div class="chat-item-info">
          <div class="chat-item-top">
            <h4>${escapeHtml(u.name)}</h4>
          </div>
          <p class="chat-item-sub ${statusClass}">${statusText}</p>
        </div>
      `;

      item.addEventListener("click", () => {
        const privateId = [currentUser.uid, u.uid].sort().join("_");
        openChat(privateId, u);
        document.getElementById("sidebar").classList.remove("open");
      });

      usersListEl.appendChild(item);
    });

    if (currentChatId === "global") {
      document.getElementById("header-subtitle").textContent = `${onlineCount} متصل الآن • دردشة جماعية`;
      document.getElementById("header-subtitle").classList.add("is-online");
    }
  });
}

function updateChatHeaderStatus(u) {
  const subEl = document.getElementById("header-subtitle");
  const dotEl = document.getElementById("header-status-dot");
  dotEl.classList.remove("hidden");

  if (u.online) {
    subEl.textContent = "متصل الآن";
    subEl.classList.add("is-online");
    dotEl.classList.add("online");
  } else {
    subEl.textContent = formatLastSeen(u.lastSeen);
    subEl.classList.remove("is-online");
    dotEl.classList.remove("online");
  }
}

// 4. فتح محادثة (عامة أو خاصة)
document.getElementById("global-chat-item").addEventListener("click", () => {
  openChat("global", null);
  document.getElementById("sidebar").classList.remove("open");
});

function openChat(chatId, targetUser) {
  currentChatId = chatId;
  currentChatUser = targetUser;
  cancelReply();

  // تحديث التحديد في القائمة الجانبية
  document.querySelectorAll(".chat-item").forEach((el) => el.classList.remove("active"));
  if (chatId === "global") {
    document.getElementById("global-chat-item").classList.add("active");
    document.getElementById("header-title").textContent = "الجروب العام";
    document.getElementById("header-avatar").classList.add("hidden");
    document.getElementById("header-group-icon").classList.remove("hidden");
    document.getElementById("header-status-dot").classList.add("hidden");
    document.getElementById("btn-clear-chat").classList.add("hidden");
  } else if (targetUser) {
    document.getElementById("header-title").textContent = targetUser.name;
    document.getElementById("header-avatar").src = targetUser.avatar || getDefaultAvatar(targetUser.name);
    document.getElementById("header-avatar").classList.remove("hidden");
    document.getElementById("header-group-icon").classList.add("hidden");
    document.getElementById("btn-clear-chat").classList.remove("hidden");
    updateChatHeaderStatus(targetUser);
  }

  // الاستماع للرسائل
  if (messagesListener) {
    messagesListener.off();
  }

  const container = document.getElementById("messages-container");
  container.innerHTML = "";

  messagesListener = db.ref(`messages/${chatId}`).limitToLast(100);
  messagesListener.on("child_added", (snap) => {
    renderMessage(snap.key, snap.val());
  });

  messagesListener.on("child_changed", (snap) => {
    const existing = document.getElementById(`msg-${snap.key}`);
    if (existing) existing.remove();
    renderMessage(snap.key, snap.val());
  });

  messagesListener.on("child_removed", (snap) => {
    const existing = document.getElementById(`msg-${snap.key}`);
    if (existing) existing.remove();
  });
}

// 5. عرض الرسالة في الشاشة
function renderMessage(msgId, msg) {
  const container = document.getElementById("messages-container");
  const isMine = msg.senderId === currentUser.uid;
  const bubble = document.createElement("div");
  bubble.id = `msg-${msgId}`;
  bubble.className = "message-bubble" + (isMine ? " mine" : "");

  let html = "";
  if (!isMine) {
    html += `<div class="msg-sender">${escapeHtml(msg.senderName)}</div>`;
  }
  if (msg.forwarded) {
    html += `<div class="msg-forwarded">↪️ رسالة مُعاد توجيهها</div>`;
  }
  if (msg.replyTo) {
    html += `<div class="msg-reply-quote"><strong>${escapeHtml(msg.replyTo.senderName)}:</strong> ${escapeHtml(msg.replyTo.text)}</div>`;
  }

  // محتوى الرسالة (نص أو وسائط أو عرض لمرة واحدة)
  if (msg.mediaUrl) {
    if (msg.viewOnce) {
      const openedBy = msg.openedBy || {};
      if (openedBy[currentUser.uid] && !isMine) {
        html += `<div class="view-once-opened">🚫 تم فتح الوسائط (عرض لمرة واحدة)</div>`;
      } else {
        html += `<button type="button" class="view-once-btn" data-action="view-once">👁️‍🗨️ عرض لمرة واحدة</button>`;
      }
    } else {
      if (msg.mediaType && msg.mediaType.startsWith("video")) {
        html += `<video src="${msg.mediaUrl}" controls class="msg-media"></video>`;
      } else {
        html += `<img src="${msg.mediaUrl}" alt="صورة" class="msg-media" data-action="preview" />`;
      }
    }
  }

  if (msg.text) {
    html += `<div class="msg-text">${escapeHtml(msg.text)}</div>`;
  }

  const time = msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }) : "";
  html += `
    <div class="msg-footer">
      <span>${time}</span>
      <div class="msg-actions">
        <button type="button" class="msg-action-btn" data-action="reply">رد</button>
        <button type="button" class="msg-action-btn" data-action="forward">توجيه</button>
        ${isMine ? `<button type="button" class="msg-action-btn" data-action="delete">حذف</button>` : ""}
      </div>
    </div>
  `;

  bubble.innerHTML = html;

  // ربط أزرار الرسالة بشكل مباشر ومستقل
  const replyBtn = bubble.querySelector('[data-action="reply"]');
  if (replyBtn) {
    replyBtn.addEventListener("click", () => setReply(msg));
  }

  const forwardBtn = bubble.querySelector('[data-action="forward"]');
  if (forwardBtn) {
    forwardBtn.addEventListener("click", () => openForwardModal(msg));
  }

  const deleteBtn = bubble.querySelector('[data-action="delete"]');
  if (deleteBtn) {
    deleteBtn.addEventListener("click", () => {
      db.ref(`messages/${currentChatId}/${msgId}`).remove();
    });
  }

  const previewImg = bubble.querySelector('[data-action="preview"]');
  if (previewImg) {
    previewImg.addEventListener("click", () => openMediaModal(msg.mediaUrl, msg.mediaType, false));
  }

  const viewOnceBtn = bubble.querySelector('[data-action="view-once"]');
  if (viewOnceBtn) {
    viewOnceBtn.addEventListener("click", () => {
      openMediaModal(msg.mediaUrl, msg.mediaType, true);
      if (!isMine) {
        db.ref(`messages/${currentChatId}/${msgId}/openedBy/${currentUser.uid}`).set(true);
      }
    });
  }

  container.appendChild(bubble);
  container.scrollTop = container.scrollHeight;
}

// 6. إرسال الرسائل والملفات
document.getElementById("btn-send").addEventListener("click", sendTextMessage);
document.getElementById("message-input").addEventListener("keypress", (e) => {
  if (e.key === "Enter") sendTextMessage();
});

async function sendTextMessage() {
  const input = document.getElementById("message-input");
  const text = input.value.trim();
  if (!text || !currentUser) return;

  input.value = "";
  const msgPayload = {
    senderId: currentUser.uid,
    senderName: currentUserData.name || currentUser.email,
    text: text,
    timestamp: firebase.database.ServerValue.TIMESTAMP
  };

  if (replyToMessage) {
    msgPayload.replyTo = {
      senderName: replyToMessage.senderName,
      text: replyToMessage.text || "وسائط مرفقة"
    };
    cancelReply();
  }

  await db.ref(`messages/${currentChatId}`).push(msgPayload);
}

// تبديل وضع العرض لمرة واحدة
document.getElementById("btn-view-once-toggle").addEventListener("click", (e) => {
  isViewOnceMode = !isViewOnceMode;
  e.currentTarget.classList.toggle("active-toggle", isViewOnceMode);
});

// رفع صورة أو فيديو
document.getElementById("file-input").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file || !currentUser) return;

  if (file.size > 5 * 1024 * 1024) {
    alert("حجم الملف كبير جداً. الحد الأقصى 5 ميجابايت.");
    e.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = async (event) => {
    const base64Data = event.target.result;
    const msgPayload = {
      senderId: currentUser.uid,
      senderName: currentUserData.name || currentUser.email,
      mediaUrl: base64Data,
      mediaType: file.type,
      viewOnce: isViewOnceMode,
      timestamp: firebase.database.ServerValue.TIMESTAMP
    };

    if (replyToMessage) {
      msgPayload.replyTo = {
        senderName: replyToMessage.senderName,
        text: replyToMessage.text || "وسائط مرفقة"
      };
      cancelReply();
    }

    await db.ref(`messages/${currentChatId}`).push(msgPayload);
    isViewOnceMode = false;
    document.getElementById("btn-view-once-toggle").classList.remove("active-toggle");
    e.target.value = "";
  };
  reader.readAsDataURL(file);
});

// 7. الرد، إعادة التوجيه، المعاينة، والقائمة الجانبية
function setReply(msg) {
  replyToMessage = msg;
  document.getElementById("reply-bar").classList.remove("hidden");
  document.getElementById("reply-to-name").textContent = `الرد على ${msg.senderName}`;
  document.getElementById("reply-to-text").textContent = msg.text || "وسائط مرفقة";
  document.getElementById("message-input").focus();
}

function cancelReply() {
  replyToMessage = null;
  document.getElementById("reply-bar").classList.add("hidden");
}

document.getElementById("btn-cancel-reply").addEventListener("click", cancelReply);

function openMediaModal(url, type, isViewOnce) {
  const modal = document.getElementById("media-modal");
  const body = document.getElementById("modal-body");
  const downloadBtn = document.getElementById("btn-download-media");

  body.innerHTML = "";
  if (type && type.startsWith("video")) {
    body.innerHTML = `<video src="${url}" controls autoplay></video>`;
  } else {
    body.innerHTML = `<img src="${url}" alt="معاينة" />`;
  }

  if (isViewOnce) {
    downloadBtn.classList.add("hidden");
  } else {
    downloadBtn.classList.remove("hidden");
    downloadBtn.href = url;
  }

  modal.classList.remove("hidden");
}

document.getElementById("btn-close-modal").addEventListener("click", () => {
  document.getElementById("media-modal").classList.add("hidden");
  document.getElementById("modal-body").innerHTML = "";
});

function openForwardModal(msg) {
  forwardMessageData = msg;
  const targetsEl = document.getElementById("forward-targets");
  targetsEl.innerHTML = "";

  // خيار الجروب العام
  const globalOpt = document.createElement("div");
  globalOpt.className = "forward-target-item";
  globalOpt.innerHTML = `<span>🌐 الجروب العام</span><span>إرسال</span>`;
  globalOpt.addEventListener("click", () => executeForward("global"));
  targetsEl.appendChild(globalOpt);

  // خيارات الأعضاء
  Object.values(usersCache).forEach((u) => {
    if (u.uid === currentUser.uid) return;
    const item = document.createElement("div");
    item.className = "forward-target-item";
    item.innerHTML = `<span>👤 ${escapeHtml(u.name)}</span><span>إرسال</span>`;
    const privateId = [currentUser.uid, u.uid].sort().join("_");
    item.addEventListener("click", () => executeForward(privateId));
    targetsEl.appendChild(item);
  });

  document.getElementById("forward-modal").classList.remove("hidden");
}

async function executeForward(targetChatId) {
  if (!forwardMessageData) return;
  const payload = {
    senderId: currentUser.uid,
    senderName: currentUserData.name || currentUser.email,
    text: forwardMessageData.text || "",
    mediaUrl: forwardMessageData.mediaUrl || null,
    mediaType: forwardMessageData.mediaType || null,
    forwarded: true,
    timestamp: firebase.database.ServerValue.TIMESTAMP
  };
  await db.ref(`messages/${targetChatId}`).push(payload);
  document.getElementById("forward-modal").classList.add("hidden");
  forwardMessageData = null;
}

document.getElementById("btn-close-forward").addEventListener("click", () => {
  document.getElementById("forward-modal").classList.add("hidden");
});

// زر القائمة الجانبية للجوال
document.getElementById("btn-toggle-sidebar").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
});

// مسح المحادثة الخاصة
document.getElementById("btn-clear-chat").addEventListener("click", async () => {
  if (currentChatId !== "global" && confirm("هل تريد مسح جميع رسائل هذه المحادثة؟")) {
    await db.ref(`messages/${currentChatId}`).remove();
    document.getElementById("messages-container").innerHTML = "";
  }
});

// لوحة تحكم المطور
document.getElementById("btn-admin-panel").addEventListener("click", () => {
  document.getElementById("admin-modal").classList.remove("hidden");
});

document.getElementById("btn-close-admin").addEventListener("click", () => {
  document.getElementById("admin-modal").classList.add("hidden");
});

document.getElementById("btn-admin-clear-global").addEventListener("click", async () => {
  if (confirm("هل أنت متأكد من مسح رسائل الجروب العام بالكامل؟")) {
    await db.ref("messages/global").remove();
    if (currentChatId === "global") {
      document.getElementById("messages-container").innerHTML = "";
    }
    alert("تم مسح رسائل الجروب العام.");
  }
});

function escapeHtml(text) {
  if (!text) return "";
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}
