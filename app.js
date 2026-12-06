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
  get,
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
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// عناصر الواجهة
const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const googleLoginBtn = document.getElementById("google-login-btn");
const authError = document.getElementById("auth-error");

const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const toggleSidebarBtn = document.getElementById("toggle-sidebar-btn");
const logoutBtn = document.getElementById("logout-btn");
const adminBtn = document.getElementById("admin-btn");
const clearChatBtn = document.getElementById("clear-chat-btn");

const myAvatar = document.getElementById("my-avatar");
const myName = document.getElementById("my-name");
const searchUsersInput = document.getElementById("search-users");
const publicChatItem = document.getElementById("public-chat-item");
const onlineCountBadge = document.getElementById("online-count-badge");
const usersListEl = document.getElementById("users-list");

const activeChatAvatar = document.getElementById("active-chat-avatar");
const activeChatTitle = document.getElementById("active-chat-title");
const activeChatSubtitle = document.getElementById("active-chat-subtitle");
const messagesContainer = document.getElementById("messages-container");

const replyBar = document.getElementById("reply-bar");
const replyToName = document.getElementById("reply-to-name");
const replyToText = document.getElementById("reply-to-text");
const cancelReplyBtn = document.getElementById("cancel-reply-btn");

const mediaPreviewBar = document.getElementById("media-preview-bar");
const mediaPreviewBox = document.getElementById("media-preview-box");
const viewOnceCheckbox = document.getElementById("view-once-checkbox");
const cancelMediaBtn = document.getElementById("cancel-media-btn");

const messageForm = document.getElementById("message-form");
const fileInput = document.getElementById("file-input");
const attachBtn = document.getElementById("attach-btn");
const messageInput = document.getElementById("message-input");

const mediaModal = document.getElementById("media-modal");
const modalTitle = document.getElementById("modal-title");
const modalBody = document.getElementById("modal-body");
const downloadMediaBtn = document.getElementById("download-media-btn");
const closeModalBtn = document.getElementById("close-modal-btn");

const forwardModal = document.getElementById("forward-modal");
const forwardTargetsList = document.getElementById("forward-targets-list");
const closeForwardBtn = document.getElementById("close-forward-btn");

const adminModal = document.getElementById("admin-modal");
const closeAdminBtn = document.getElementById("close-admin-btn");
const adminWipePublicBtn = document.getElementById("admin-wipe-public-btn");
const adminUsersList = document.getElementById("admin-users-list");

// حالة التطبيق
let currentUser = null;
let isDeveloper = false;
let allUsers = {};
let activeChat = { type: "public", id: "public", name: "الجروب العام" };
let unsubscribeMessages = null;
let replyContext = null;
let pendingMedia = null;
let forwardingMessage = null;

// معالجة نتيجة إعادة التوجيه (إن حدثت على الهاتف)
getRedirectResult(auth).catch((err) => {
  showAuthError(err);
});

function showAuthError(err) {
  console.error(err);
  authError.classList.remove("hidden");
  if (err.code === "auth/unauthorized-domain") {
    authError.textContent =
      "تنبيه: يجب إضافة النطاق (zenon90.github.io) إلى Authorized domains داخل إعدادات Authentication في Firebase.";
  } else if (err.code === "auth/operation-not-allowed") {
    authError.textContent =
      "تنبيه: يرجى تفعيل مزود Google داخل قسم Sign-in method في Firebase Authentication.";
  } else if (err.code === "auth/popup-closed-by-user") {
    authError.textContent = "تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.";
  } else {
    authError.textContent = "خطأ في تسجيل الدخول: " + (err.message || err.code);
  }
}

// زر تسجيل الدخول بجوجل
googleLoginBtn.addEventListener("click", async () => {
  authError.classList.add("hidden");
  googleLoginBtn.disabled = true;
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    if (err.code === "auth/popup-blocked") {
      try {
        await signInWithRedirect(auth, googleProvider);
        return;
      } catch (redirectErr) {
        showAuthError(redirectErr);
      }
    } else {
      showAuthError(err);
    }
  } finally {
    googleLoginBtn.disabled = false;
  }
});

// مراقبة حالة المصادقة
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentUser = null;
    appScreen.classList.add("hidden");
    authScreen.classList.remove("hidden");
    return;
  }

  currentUser = user;
  authScreen.classList.add("hidden");
  appScreen.classList.remove("hidden");

  const displayName = user.displayName || user.email?.split("@")[0] || "عضو";
  const photoURL =
    user.photoURL ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=7c3aed&color=fff`;

  myName.textContent = displayName;
  myAvatar.src = photoURL;

  await setupUserAndPresence(user, displayName, photoURL);
  listenToAllUsers();
  openChat({ type: "public", id: "public", name: "الجروب العام" });
});

// تسجيل بيانات المستخدم ونظام متصل الآن / آخر ظهور
async function setupUserAndPresence(user, displayName, photoURL) {
  const userRef = ref(db, `users/${user.uid}`);
  const devRef = ref(db, "config/developerUid");

  try {
    const devSnap = await get(devRef);
    if (!devSnap.exists()) {
      await set(devRef, user.uid);
      isDeveloper = true;
    } else {
      isDeveloper = devSnap.val() === user.uid;
    }
  } catch (e) {
    console.warn("تعذر التحقق من صلاحية المطور:", e);
  }

  if (isDeveloper) {
    adminBtn.classList.remove("hidden");
    clearChatBtn.classList.remove("hidden");
  } else {
    adminBtn.classList.add("hidden");
    clearChatBtn.classList.add("hidden");
  }

  await update(userRef, {
    uid: user.uid,
    name: displayName,
    email: user.email || "",
    photoURL: photoURL,
    online: true,
    lastSeen: serverTimestamp()
  });

  const connectedRef = ref(db, ".info/connected");
  onValue(connectedRef, (snap) => {
    if (snap.val() === true && currentUser) {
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

// تنسيق آخر ظهور
function formatLastSeen(userObj) {
  if (!userObj) return "غير متصل";
  if (userObj.online === true) return "متصل الآن";
  if (!userObj.lastSeen) return "غير متصل";

  const date = new Date(userObj.lastSeen);
  const now = new Date();
  const timeStr = date.toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit"
  });

  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return `آخر ظهور: اليوم الساعة ${timeStr}`;
  }

  const dateStr = date.toLocaleDateString("ar-EG", {
    month: "short",
    day: "numeric"
  });
  return `آخر ظهور: ${dateStr} الساعة ${timeStr}`;
}

// الاستماع لجميع الأعضاء وحالاتهم اللحظية
function listenToAllUsers() {
  const usersRef = ref(db, "users");
  onValue(usersRef, (snapshot) => {
    allUsers = snapshot.val() || {};

    if (currentUser && allUsers[currentUser.uid]?.banned) {
      alert("تم حظر حسابك من قبل إدارة التطبيق.");
      signOut(auth);
      return;
    }

    renderUsersList();
    updateActiveChatHeader();
    if (!adminModal.classList.contains("hidden")) {
      renderAdminUsers();
    }
  });
}

function renderUsersList() {
  const filter = searchUsersInput.value.trim().toLowerCase();
  usersListEl.innerHTML = "";
  let onlineCount = 0;

  Object.values(allUsers).forEach((u) => {
    if (u.online === true) onlineCount++;
    if (!currentUser || u.uid === currentUser.uid) return;
    if (filter && !(u.name || "").toLowerCase().includes(filter)) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "chat-item" +
      (activeChat.type === "private" && activeChat.uid === u.uid ? " active" : "");

    const isOnline = u.online === true;
    const statusText = formatLastSeen(u);

    btn.innerHTML = `
      <div class="avatar-wrapper">
        <img src="${u.photoURL || ""}" alt="" class="avatar-img" />
        <span class="status-dot ${isOnline ? "online" : ""}"></span>
      </div>
      <div class="chat-item-info">
        <div class="chat-item-top">
          <span class="chat-item-name">${escapeHtml(u.name || "عضو")}</span>
        </div>
        <div class="chat-item-sub ${isOnline ? "online-text" : ""}">${statusText}</div>
      </div>
    `;

    btn.addEventListener("click", () => {
      const chatId = [currentUser.uid, u.uid].sort().join("_");
      openChat({
        type: "private",
        id: chatId,
        uid: u.uid,
        name: u.name || "عضو",
        photoURL: u.photoURL || ""
      });
      closeSidebarMobile();
    });

    usersListEl.appendChild(btn);
  });

  onlineCountBadge.textContent = `${onlineCount} متصل`;
  if (activeChat.type === "public") {
    activeChatSubtitle.textContent = `${onlineCount} عضو متصل الآن`;
  }
}

function updateActiveChatHeader() {
  if (activeChat.type === "public") {
    activeChatAvatar.innerHTML = "#";
    activeChatTitle.textContent = "الجروب العام";
    const onlineCount = Object.values(allUsers).filter((u) => u.online === true).length;
    activeChatSubtitle.textContent = `${onlineCount} عضو متصل الآن`;
    activeChatSubtitle.className = "active-subtitle online-text";
    publicChatItem.classList.add("active");
  } else {
    publicChatItem.classList.remove("active");
    const targetUser = allUsers[activeChat.uid];
    const name = targetUser?.name || activeChat.name;
    const photo = targetUser?.photoURL || activeChat.photoURL;
    activeChatAvatar.innerHTML = `<img src="${photo}" class="avatar-img" alt="" />`;
    activeChatTitle.textContent = name;
    const isOnline = targetUser?.online === true;
    activeChatSubtitle.textContent = formatLastSeen(targetUser);
    activeChatSubtitle.className = "active-subtitle" + (isOnline ? " online-text" : "");
  }
}

function openChat(chatObj) {
  activeChat = chatObj;
  cancelReply();
  updateActiveChatHeader();
  renderUsersList();

  if (unsubscribeMessages) {
    unsubscribeMessages();
    unsubscribeMessages = null;
  }

  const path =
    chatObj.type === "public"
      ? "messages/public"
      : `messages/private/${chatObj.id}`;

  const msgRef = ref(db, path);
  unsubscribeMessages = onValue(msgRef, (snapshot) => {
    const data = snapshot.val() || {};
    renderMessages(data, path);
  });
}

function renderMessages(data, basePath) {
  messagesContainer.innerHTML = "";
  const entries = Object.entries(data).sort(
    (a, b) => (a[1].timestamp || 0) - (b[1].timestamp || 0)
  );

  entries.forEach(([msgId, msg]) => {
    const isMine = currentUser && msg.senderId === currentUser.uid;
    const row = document.createElement("div");
    row.className = `msg-row ${isMine ? "mine" : "theirs"}`;

    if (!isMine && activeChat.type === "public") {
      const senderEl = document.createElement("div");
      senderEl.className = "msg-sender";
      senderEl.textContent = msg.senderName || "عضو";
      row.appendChild(senderEl);
    }

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble";

    if (msg.forwarded) {
      const fwd = document.createElement("div");
      fwd.className = "msg-forwarded";
      fwd.textContent = "↪ رسالة مُعاد توجيهها";
      bubble.appendChild(fwd);
    }

    if (msg.replyTo) {
      const rep = document.createElement("div");
      rep.className = "msg-reply-box";
      rep.innerHTML = `<strong>${escapeHtml(msg.replyTo.senderName)}</strong>: ${escapeHtml(
        msg.replyTo.text || "مرفق"
      )}`;
      bubble.appendChild(rep);
    }

    if (msg.mediaData) {
      if (msg.viewOnce) {
        const openedBy = msg.openedBy || {};
        const alreadyOpened = currentUser && openedBy[currentUser.uid];
        const voBtn = document.createElement("button");
        voBtn.type = "button";
        voBtn.className = "view-once-btn" + (alreadyOpened ? " opened" : "");
        voBtn.textContent = alreadyOpened
          ? "تمت المشاهدة"
          : `① عرض ${msg.mediaType === "video" ? "الفيديو" : "الصورة"} لمرة واحدة`;

        if (!alreadyOpened) {
          voBtn.addEventListener("click", async () => {
            openMediaModal(msg.mediaData, msg.mediaType, true);
            await update(ref(db, `${basePath}/${msgId}/openedBy`), {
              [currentUser.uid]: true
            });
          });
        }
        bubble.appendChild(voBtn);
      } else {
        if (msg.mediaType === "video") {
          const vid = document.createElement("video");
          vid.src = msg.mediaData;
          vid.className = "msg-media";
          vid.controls = true;
          bubble.appendChild(vid);
        } else {
          const img = document.createElement("img");
          img.src = msg.mediaData;
          img.className = "msg-media";
          img.addEventListener("click", () => openMediaModal(msg.mediaData, "image", false));
          bubble.appendChild(img);
        }
      }
    }

    if (msg.text) {
      const textEl = document.createElement("div");
      textEl.textContent = msg.text;
      bubble.appendChild(textEl);
    }

    const footer = document.createElement("div");
    footer.className = "msg-footer";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = msg.timestamp
      ? new Date(msg.timestamp).toLocaleTimeString("ar-EG", {
          hour: "2-digit",
          minute: "2-digit"
        })
      : "";

    const actions = document.createElement("div");
    actions.className = "msg-actions";

    const replyBtn = document.createElement("button");
    replyBtn.type = "button";
    replyBtn.className = "msg-action-btn";
    replyBtn.textContent = "رد";
    replyBtn.addEventListener("click", () => {
      replyContext = {
        senderName: msg.senderName || "عضو",
        text: msg.text || (msg.mediaType === "video" ? "فيديو" : "صورة")
      };
      replyToName.textContent = replyContext.senderName;
      replyToText.textContent = replyContext.text;
      replyBar.classList.remove("hidden");
      messageInput.focus();
    });
    actions.appendChild(replyBtn);

    if (!msg.viewOnce) {
      const fwdBtn = document.createElement("button");
      fwdBtn.type = "button";
      fwdBtn.className = "msg-action-btn";
      fwdBtn.textContent = "توجيه";
      fwdBtn.addEventListener("click", () => openForwardModal(msg));
      actions.appendChild(fwdBtn);
    }

    if (isMine || isDeveloper) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "msg-action-btn";
      delBtn.textContent = "حذف";
      delBtn.addEventListener("click", () => {
        remove(ref(db, `${basePath}/${msgId}`));
      });
      actions.appendChild(delBtn);
    }

    footer.appendChild(timeSpan);
    footer.appendChild(actions);
    bubble.appendChild(footer);
    row.appendChild(bubble);
    messagesContainer.appendChild(row);
  });

  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// إرسال رسالة
messageForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const text = messageInput.value.trim();
  if (!text && !pendingMedia) return;

  const path =
    activeChat.type === "public"
      ? "messages/public"
      : `messages/private/${activeChat.id}`;

  const payload = {
    senderId: currentUser.uid,
    senderName: myName.textContent,
    text: text,
    timestamp: Date.now()
  };

  if (replyContext) {
    payload.replyTo = replyContext;
  }

  if (pendingMedia) {
    payload.mediaData = pendingMedia.data;
    payload.mediaType = pendingMedia.type;
    payload.viewOnce = viewOnceCheckbox.checked;
  }

  messageInput.value = "";
  cancelReply();
  clearPendingMedia();

  await push(ref(db, path), payload);
});

// إرفاق وسائط
attachBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (!file) return;

  if (file.size > 4 * 1024 * 1024) {
    alert("حجم الملف كبير جداً. الحد الأقصى هو 4 ميجابايت.");
    fileInput.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const type = file.type.startsWith("video") ? "video" : "image";
    pendingMedia = { data: reader.result, type };
    mediaPreviewBox.innerHTML =
      type === "video"
        ? `<video src="${reader.result}" muted></video>`
        : `<img src="${reader.result}" alt="" />`;
    mediaPreviewBar.classList.remove("hidden");
  };
  reader.readAsDataURL(file);
});

function clearPendingMedia() {
  pendingMedia = null;
  fileInput.value = "";
  viewOnceCheckbox.checked = false;
  mediaPreviewBox.innerHTML = "";
  mediaPreviewBar.classList.add("hidden");
}

cancelMediaBtn.addEventListener("click", clearPendingMedia);

function cancelReply() {
  replyContext = null;
  replyBar.classList.add("hidden");
}
cancelReplyBtn.addEventListener("click", cancelReply);

// معاينة الوسائط
function openMediaModal(src, type, isViewOnce) {
  modalTitle.textContent = isViewOnce ? "عرض لمرة واحدة" : "معاينة الوسائط";
  modalBody.innerHTML =
    type === "video"
      ? `<video src="${src}" controls autoplay></video>`
      : `<img src="${src}" alt="" />`;

  if (!isViewOnce) {
    downloadMediaBtn.href = src;
    downloadMediaBtn.classList.remove("hidden");
  } else {
    downloadMediaBtn.classList.add("hidden");
  }

  mediaModal.classList.remove("hidden");
}

closeModalBtn.addEventListener("click", () => {
  modalBody.innerHTML = "";
  mediaModal.classList.add("hidden");
});

// إعادة التوجيه
function openForwardModal(msg) {
  forwardingMessage = msg;
  forwardTargetsList.innerHTML = "";

  const pubBtn = document.createElement("button");
  pubBtn.type = "button";
  pubBtn.className = "chat-item";
  pubBtn.textContent = "# الجروب العام";
  pubBtn.addEventListener("click", () => executeForward("messages/public"));
  forwardTargetsList.appendChild(pubBtn);

  Object.values(allUsers).forEach((u) => {
    if (!currentUser || u.uid === currentUser.uid) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chat-item";
    btn.textContent = u.name || "عضو";
    const chatId = [currentUser.uid, u.uid].sort().join("_");
    btn.addEventListener("click", () => executeForward(`messages/private/${chatId}`));
    forwardTargetsList.appendChild(btn);
  });

  forwardModal.classList.remove("hidden");
}

async function executeForward(targetPath) {
  if (!forwardingMessage || !currentUser) return;
  await push(ref(db, targetPath), {
    senderId: currentUser.uid,
    senderName: myName.textContent,
    text: forwardingMessage.text || "",
    mediaData: forwardingMessage.mediaData || null,
    mediaType: forwardingMessage.mediaType || null,
    forwarded: true,
    timestamp: Date.now()
  });
  forwardingMessage = null;
  forwardModal.classList.add("hidden");
}

closeForwardBtn.addEventListener("click", () => {
  forwardingMessage = null;
  forwardModal.classList.add("hidden");
});

// لوحة تحكم المطور
adminBtn.addEventListener("click", () => {
  if (!isDeveloper) return;
  renderAdminUsers();
  adminModal.classList.remove("hidden");
});

closeAdminBtn.addEventListener("click", () => adminModal.classList.add("hidden"));

adminWipePublicBtn.addEventListener("click", async () => {
  if (!isDeveloper) return;
  if (confirm("هل أنت متأكد من مسح جميع رسائل الجروب العام؟")) {
    await remove(ref(db, "messages/public"));
  }
});

clearChatBtn.addEventListener("click", async () => {
  if (!isDeveloper || activeChat.type !== "public") return;
  if (confirm("مسح جميع رسائل الجروب العام؟")) {
    await remove(ref(db, "messages/public"));
  }
});

function renderAdminUsers() {
  adminUsersList.innerHTML = "";
  Object.values(allUsers).forEach((u) => {
    if (!currentUser || u.uid === currentUser.uid) return;
    const row = document.createElement("div");
    row.className = "admin-user-row";
    row.innerHTML = `<span>${escapeHtml(u.name || "عضو")} (${escapeHtml(u.email || "")})</span>`;

    const banBtn = document.createElement("button");
    banBtn.type = "button";
    banBtn.className = "icon-btn danger";
    banBtn.style.width = "auto";
    banBtn.style.padding = "0 10px";
    banBtn.textContent = u.banned ? "إلغاء الحظر" : "حظر";
    banBtn.addEventListener("click", () => {
      update(ref(db, `users/${u.uid}`), { banned: !u.banned });
    });

    row.appendChild(banBtn);
    adminUsersList.appendChild(row);
  });
}

// أحداث عامة للقائمة الجانبية والخروج
publicChatItem.addEventListener("click", () => {
  openChat({ type: "public", id: "public", name: "الجروب العام" });
  closeSidebarMobile();
});

searchUsersInput.addEventListener("input", renderUsersList);

toggleSidebarBtn.addEventListener("click", () => {
  sidebar.classList.add("open");
  sidebarBackdrop.classList.remove("hidden");
});

function closeSidebarMobile() {
  sidebar.classList.remove("open");
  sidebarBackdrop.classList.add("hidden");
}

sidebarBackdrop.addEventListener("click", closeSidebarMobile);

logoutBtn.addEventListener("click", async () => {
  if (currentUser) {
    await update(ref(db, `users/${currentUser.uid}`), {
      online: false,
      lastSeen: serverTimestamp()
    });
  }
  await signOut(auth);
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
