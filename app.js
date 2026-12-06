import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  onAuthStateChanged,
  updateProfile,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase,
  ref,
  push,
  onValue,
  onDisconnect,
  serverTimestamp,
  update,
  remove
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

// عناصر المصادقة
const authScreen = document.getElementById("auth-screen");
const chatScreen = document.getElementById("chat-screen");
const googleLoginBtn = document.getElementById("google-login-btn");
const googleBtnText = document.getElementById("google-btn-text");
const authError = document.getElementById("auth-error");
const logoutBtn = document.getElementById("logout-btn");

// عناصر القائمة الجانبية
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const openSidebarBtn = document.getElementById("open-sidebar-btn");
const closeSidebarBtn = document.getElementById("close-sidebar-btn");

const myAvatar = document.getElementById("my-avatar");
const myName = document.getElementById("my-name");
const myBioPreview = document.getElementById("my-bio-preview");
const usersListEl = document.getElementById("users-list");
const publicChatItem = document.getElementById("public-chat-item");
const onlineCountText = document.getElementById("online-count-text");

// عناصر المحادثة والإدخال
const currentChatTitle = document.getElementById("current-chat-title");
const currentChatStatus = document.getElementById("current-chat-status");
const messagesContainer = document.getElementById("messages-container");
const messageForm = document.getElementById("message-form");
const messageInput = document.getElementById("message-input");
const attachBtn = document.getElementById("attach-btn");
const imageInput = document.getElementById("image-input");
const emojiBtn = document.getElementById("emoji-btn");
const emojiPicker = document.getElementById("emoji-picker");

// شريط الرد ومعاينة الصور
const replyBar = document.getElementById("reply-bar");
const replyToName = document.getElementById("reply-to-name");
const replyToText = document.getElementById("reply-to-text");
const cancelReplyBtn = document.getElementById("cancel-reply-btn");

const imagePreviewBar = document.getElementById("image-preview-bar");
const previewThumb = document.getElementById("preview-thumb");
const viewOnceCheckbox = document.getElementById("view-once-checkbox");
const cancelImageBtn = document.getElementById("cancel-image-btn");

// نافذة تعديل الملف الشخصي
const openProfileBtn = document.getElementById("open-profile-btn");
const profileModal = document.getElementById("profile-modal");
const closeProfileModalBtn = document.getElementById("close-profile-modal-btn");
const cancelProfileBtn = document.getElementById("cancel-profile-btn");
const profileForm = document.getElementById("profile-form");
const editAvatarPreview = document.getElementById("edit-avatar-preview");
const editAvatarFile = document.getElementById("edit-avatar-file");
const editNameInput = document.getElementById("edit-name-input");
const editBioInput = document.getElementById("edit-bio-input");
const profileMsg = document.getElementById("profile-msg");
const saveProfileBtn = document.getElementById("save-profile-btn");

// نافذة عرض الصور
const imageViewerModal = document.getElementById("image-viewer-modal");
const viewerImg = document.getElementById("viewer-img");
const closeViewerBtn = document.getElementById("close-viewer-btn");

let currentUser = null;
let myProfileData = {};
let currentChatType = "public";
let selectedPeerUid = null;
let allUsersData = {};
let messagesUnsubscribe = null;
let replyingTo = null;
let pendingImageBase64 = null;
let pendingAvatarBase64 = null;
let isSigningIn = false;

function getFallbackAvatar(name) {
  return `https://ui-avatars.com/api/?background=6c47ff&color=fff&name=${encodeURIComponent(name || "User")}`;
}

function setLoginLoading(loading) {
  isSigningIn = loading;
  googleLoginBtn.disabled = loading;
  googleBtnText.textContent = loading ? "جاري تسجيل الدخول..." : "المتابعة باستخدام Google";
}

function mapAuthError(error) {
  const code = error?.code || "";
  if (code === "auth/popup-closed-by-user") {
    return "تم إغلاق نافذة تسجيل الدخول قبل الإكمال.";
  }
  if (code === "auth/unauthorized-domain") {
    return "هذا النطاق غير مصرح به في Firebase Authentication. أضف النطاق في إعدادات Firebase.";
  }
  if (code === "auth/operation-not-allowed") {
    return "تسجيل الدخول عبر Google غير مفعّل في لوحة تحكم Firebase.";
  }
  if (code === "auth/network-request-failed") {
    return "تعذر الاتصال بالشبكة. تحقق من اتصال الإنترنت وحاول مجدداً.";
  }
  return "حدث خطأ أثناء تسجيل الدخول: " + (error?.message || "خطأ غير معروف");
}

// معالجة العودة من signInWithRedirect
getRedirectResult(auth)
  .then((result) => {
    if (result?.user) {
      setLoginLoading(false);
    }
  })
  .catch((error) => {
    setLoginLoading(false);
    if (error) {
      authError.textContent = mapAuthError(error);
    }
  });

// زر المتابعة باستخدام Google
googleLoginBtn.addEventListener("click", async () => {
  if (isSigningIn) return;
  authError.textContent = "";
  setLoginLoading(true);

  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    const code = error?.code || "";
    if (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request") {
      try {
        await signInWithRedirect(auth, googleProvider);
        return;
      } catch (redirectErr) {
        authError.textContent = mapAuthError(redirectErr);
      }
    } else {
      authError.textContent = mapAuthError(error);
    }
  } finally {
    setLoginLoading(false);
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

// التحكم بالقائمة الجانبية
function openSidebar() {
  sidebar.classList.add("open");
  sidebarBackdrop.classList.remove("hidden");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarBackdrop.classList.add("hidden");
}

openSidebarBtn.addEventListener("click", openSidebar);
closeSidebarBtn.addEventListener("click", closeSidebar);
sidebarBackdrop.addEventListener("click", closeSidebar);

// ضغط الصور وتحويلها إلى Base64
function compressImage(file, maxSize = 720, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// تعديل الملف الشخصي
openProfileBtn.addEventListener("click", () => {
  if (!currentUser) return;
  pendingAvatarBase64 = null;
  profileMsg.textContent = "";
  const currentName = myProfileData.name || currentUser.displayName || "مستخدم";
  const currentPhoto = myProfileData.photoURL || currentUser.photoURL || getFallbackAvatar(currentName);
  const currentBio = myProfileData.bio || "";

  editNameInput.value = currentName;
  editBioInput.value = currentBio;
  editAvatarPreview.src = currentPhoto;
  profileModal.classList.remove("hidden");
});

function closeProfileModal() {
  profileModal.classList.add("hidden");
}

closeProfileModalBtn.addEventListener("click", closeProfileModal);
cancelProfileBtn.addEventListener("click", closeProfileModal);

editAvatarFile.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    pendingAvatarBase64 = await compressImage(file, 256, 0.78);
    editAvatarPreview.src = pendingAvatarBase64;
  } catch (_) {
    profileMsg.textContent = "تعذر قراءة الصورة المختارة.";
  }
});

profileForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  const newName = editNameInput.value.trim();
  const newBio = editBioInput.value.trim();
  if (!newName) return;

  saveProfileBtn.disabled = true;
  profileMsg.textContent = "جاري الحفظ...";

  try {
    const newPhoto = pendingAvatarBase64 || myProfileData.photoURL || currentUser.photoURL || getFallbackAvatar(newName);

    await update(ref(db, `users/${currentUser.uid}`), {
      name: newName,
      bio: newBio,
      photoURL: newPhoto
    });

    // تحديث اسم الحساب في Firebase Auth أيضاً (روابط قصيرة فقط)
    if (!newPhoto.startsWith("data:")) {
      await updateProfile(currentUser, { displayName: newName, photoURL: newPhoto }).catch(() => {});
    } else {
      await updateProfile(currentUser, { displayName: newName }).catch(() => {});
    }

    myName.textContent = newName;
    myAvatar.src = newPhoto;
    myBioPreview.textContent = newBio || "متصل الآن";
    profileMsg.textContent = "تم حفظ التعديلات بنجاح!";
    setTimeout(closeProfileModal, 600);
  } catch (err) {
    profileMsg.textContent = "حدث خطأ أثناء الحفظ: " + err.message;
  } finally {
    saveProfileBtn.disabled = false;
  }
});

// تنسيق وقت آخر ظهور
function formatLastSeen(timestamp) {
  if (!timestamp) return "غير متصل";
  const date = new Date(timestamp);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const timeStr = date.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  if (isToday) {
    return `آخر ظهور اليوم الساعة ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString("ar-EG", { month: "short", day: "numeric" });
  return `آخر ظهور ${dateStr} الساعة ${timeStr}`;
}

// نظام متصل الآن وآخر ظهور
function setupPresence(user) {
  const userRef = ref(db, `users/${user.uid}`);
  const connectedRef = ref(db, ".info/connected");

  onValue(connectedRef, (snap) => {
    if (snap.val() === true) {
      onDisconnect(userRef).update({
        online: false,
        lastSeen: serverTimestamp()
      });

      const initialName = myProfileData.name || user.displayName || "مستخدم Google";
      const initialPhoto = myProfileData.photoURL || user.photoURL || getFallbackAvatar(initialName);

      update(userRef, {
        uid: user.uid,
        name: initialName,
        email: user.email || "",
        photoURL: initialPhoto,
        online: true,
        lastSeen: serverTimestamp()
      });
    }
  });
}

// مراقبة حالة المصادقة
onAuthStateChanged(auth, (user) => {
  setLoginLoading(false);
  if (user) {
    currentUser = user;
    authError.textContent = "";
    authScreen.classList.add("hidden");
    chatScreen.classList.remove("hidden");

    const fallbackName = user.displayName || "مستخدم";
    myName.textContent = fallbackName;
    myAvatar.src = user.photoURL || getFallbackAvatar(fallbackName);

    // جلب بيانات الملف الشخصي المحفوظة في قاعدة البيانات إن وجدت
    onValue(ref(db, `users/${user.uid}`), (snap) => {
      const val = snap.val();
      if (val) {
        myProfileData = val;
        if (val.name) myName.textContent = val.name;
        if (val.photoURL) myAvatar.src = val.photoURL;
        myBioPreview.textContent = val.bio || "متصل الآن";
      }
    });

    setupPresence(user);
    listenToUsers();
    openPublicChat();
  } else {
    currentUser = null;
    myProfileData = {};
    chatScreen.classList.add("hidden");
    authScreen.classList.remove("hidden");
  }
});

// الاستماع لقائمة الأعضاء
function listenToUsers() {
  const usersRef = ref(db, "users");
  onValue(usersRef, (snapshot) => {
    allUsersData = snapshot.val() || {};
    usersListEl.innerHTML = "";
    let onlineCount = 0;

    Object.values(allUsersData).forEach((u) => {
      if (u.online) onlineCount++;
      if (!currentUser || u.uid === currentUser.uid) return;

      const userDiv = document.createElement("div");
      userDiv.className = `user-item ${currentChatType === "private" && selectedPeerUid === u.uid ? "active" : ""}`;
      const avatarSrc = u.photoURL || getFallbackAvatar(u.name);
      const subStatus = u.online
        ? (u.bio ? `متصل الآن • ${u.bio}` : "متصل الآن")
        : formatLastSeen(u.lastSeen);

      userDiv.innerHTML = `
        <div class="avatar-wrapper">
          <img src="${avatarSrc}" class="avatar" alt="" />
          <span class="status-dot ${u.online ? "online" : ""}"></span>
        </div>
        <div class="user-item-info">
          <span class="user-item-name">${escapeHtml(u.name || "عضو")}</span>
          <span class="user-item-status">${escapeHtml(subStatus)}</span>
        </div>
      `;
      userDiv.addEventListener("click", () => {
        openPrivateChat(u.uid);
        closeSidebar();
      });
      usersListEl.appendChild(userDiv);
    });

    onlineCountText.textContent = `${onlineCount} متصل الآن`;

    if (currentChatType === "public") {
      currentChatStatus.textContent = `${onlineCount} متصل الآن`;
      currentChatStatus.classList.remove("offline");
    } else if (selectedPeerUid && allUsersData[selectedPeerUid]) {
      const peer = allUsersData[selectedPeerUid];
      if (peer.online) {
        currentChatStatus.textContent = peer.bio ? `متصل الآن • ${peer.bio}` : "متصل الآن";
        currentChatStatus.classList.remove("offline");
      } else {
        currentChatStatus.textContent = formatLastSeen(peer.lastSeen);
        currentChatStatus.classList.add("offline");
      }
    }
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getCurrentChatPath() {
  if (currentChatType === "public") return "public_messages";
  return `private_messages/${[currentUser.uid, selectedPeerUid].sort().join("_")}`;
}

// فتح الجروب العام
function openPublicChat() {
  currentChatType = "public";
  selectedPeerUid = null;
  publicChatItem.classList.add("active");
  document.querySelectorAll(".user-item").forEach((el) => el.classList.remove("active"));
  currentChatTitle.textContent = "الجروب العام";
  clearReply();
  loadMessages("public_messages");
}

publicChatItem.addEventListener("click", () => {
  openPublicChat();
  closeSidebar();
});

// فتح محادثة خاصة
function openPrivateChat(peerUid) {
  currentChatType = "private";
  selectedPeerUid = peerUid;
  publicChatItem.classList.remove("active");
  clearReply();

  const peer = allUsersData[peerUid];
  currentChatTitle.textContent = peer ? peer.name : "محادثة خاصة";
  if (peer) {
    currentChatStatus.textContent = peer.online ? "متصل الآن" : formatLastSeen(peer.lastSeen);
    currentChatStatus.classList.toggle("offline", !peer.online);
  }

  const chatId = [currentUser.uid, peerUid].sort().join("_");
  loadMessages(`private_messages/${chatId}`);
}

// الرد على رسالة
function setReply(msg) {
  replyingTo = {
    senderName: msg.senderName || "عضو",
    text: msg.text || (msg.image ? "📷 صورة" : "")
  };
  replyToName.textContent = replyingTo.senderName;
  replyToText.textContent = replyingTo.text;
  replyBar.classList.remove("hidden");
  messageInput.focus();
}

function clearReply() {
  replyingTo = null;
  replyBar.classList.add("hidden");
}

cancelReplyBtn.addEventListener("click", clearReply);

// إرفاق صورة
attachBtn.addEventListener("click", () => imageInput.click());

imageInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    pendingImageBase64 = await compressImage(file, 720, 0.72);
    previewThumb.src = pendingImageBase64;
    viewOnceCheckbox.checked = false;
    imagePreviewBar.classList.remove("hidden");
  } catch (_) {
    alert("تعذر تحميل الصورة.");
  }
  imageInput.value = "";
});

function clearPendingImage() {
  pendingImageBase64 = null;
  imagePreviewBar.classList.add("hidden");
}

cancelImageBtn.addEventListener("click", clearPendingImage);

// منتقي الإيموجي
emojiBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  emojiPicker.classList.toggle("hidden");
});

document.querySelectorAll(".emoji-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    messageInput.value += btn.textContent;
    messageInput.focus();
  });
});

document.addEventListener("click", (e) => {
  if (!emojiPicker.contains(e.target) && e.target !== emojiBtn) {
    emojiPicker.classList.add("hidden");
  }
});

// عارض الصور
function openImageViewer(src) {
  viewerImg.src = src;
  imageViewerModal.classList.remove("hidden");
}

closeViewerBtn.addEventListener("click", () => {
  imageViewerModal.classList.add("hidden");
  viewerImg.src = "";
});

imageViewerModal.addEventListener("click", (e) => {
  if (e.target === imageViewerModal) {
    imageViewerModal.classList.add("hidden");
    viewerImg.src = "";
  }
});

// تحميل وعرض الرسائل
function loadMessages(path) {
  if (messagesUnsubscribe) messagesUnsubscribe();
  const msgsRef = ref(db, path);

  messagesUnsubscribe = onValue(msgsRef, (snapshot) => {
    messagesContainer.innerHTML = "";
    const data = snapshot.val() || {};

    Object.entries(data).forEach(([msgId, msg]) => {
      const isMe = currentUser && msg.senderUid === currentUser.uid;
      const msgDiv = document.createElement("div");
      msgDiv.className = `message ${isMe ? "sent" : "received"}`;

      const timeStr = msg.timestamp
        ? new Date(msg.timestamp).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
        : "";

      // الصف العلوي للرسالة (اسم المرسل + أزرار الرد والحذف)
      const topRow = document.createElement("div");
      topRow.className = "msg-top-row";

      const senderSpan = document.createElement("span");
      senderSpan.className = "msg-sender";
      senderSpan.textContent = !isMe && currentChatType === "public" ? (msg.senderName || "عضو") : "";
      topRow.appendChild(senderSpan);

      const actionsDiv = document.createElement("div");
      actionsDiv.className = "msg-actions";

      const replyBtn = document.createElement("button");
      replyBtn.type = "button";
      replyBtn.className = "msg-action-btn";
      replyBtn.title = "رد";
      replyBtn.textContent = "↩️";
      replyBtn.addEventListener("click", () => setReply(msg));
      actionsDiv.appendChild(replyBtn);

      if (isMe) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "msg-action-btn";
        delBtn.title = "حذف";
        delBtn.textContent = "🗑️";
        delBtn.addEventListener("click", () => {
          remove(ref(db, `${path}/${msgId}`));
        });
        actionsDiv.appendChild(delBtn);
      }

      topRow.appendChild(actionsDiv);
      msgDiv.appendChild(topRow);

      // الاقتباس إن وجد
      if (msg.replyTo) {
        const quoteDiv = document.createElement("div");
        quoteDiv.className = "quoted-box";
        quoteDiv.innerHTML = `
          <span class="quoted-author">${escapeHtml(msg.replyTo.senderName || "")}</span>
          <span class="quoted-text">${escapeHtml(msg.replyTo.text || "")}</span>
        `;
        msgDiv.appendChild(quoteDiv);
      }

      // الصورة إن وجدت
      if (msg.image) {
        if (msg.viewOnce) {
          const openedBy = msg.openedBy || {};
          if (openedBy[currentUser.uid] && !isMe) {
            const openedNote = document.createElement("div");
            openedNote.className = "view-once-opened";
            openedNote.textContent = "🚫 تم فتح الصورة (عرض لمرة واحدة)";
            msgDiv.appendChild(openedNote);
          } else {
            const voBtn = document.createElement("button");
            voBtn.type = "button";
            voBtn.className = "view-once-btn";
            voBtn.textContent = isMe ? "1️⃣ صورة للعرض مرة واحدة" : "1️⃣ اضغط لعرض الصورة لمرة واحدة";
            voBtn.addEventListener("click", async () => {
              openImageViewer(msg.image);
              if (!isMe) {
                await update(ref(db, `${path}/${msgId}/openedBy`), {
                  [currentUser.uid]: true
                });
              }
            });
            msgDiv.appendChild(voBtn);
          }
        } else {
          const imgEl = document.createElement("img");
          imgEl.src = msg.image;
          imgEl.className = "msg-image";
          imgEl.alt = "صورة مرسلة";
          imgEl.addEventListener("click", () => openImageViewer(msg.image));
          msgDiv.appendChild(imgEl);
        }
      }

      // النص
      if (msg.text) {
        const textDiv = document.createElement("div");
        textDiv.textContent = msg.text;
        msgDiv.appendChild(textDiv);
      }

      const timeDiv = document.createElement("div");
      timeDiv.className = "msg-time";
      timeDiv.textContent = timeStr;
      msgDiv.appendChild(timeDiv);

      messagesContainer.appendChild(msgDiv);
    });

    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  });
}

// إرسال رسالة
messageForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if ((!text && !pendingImageBase64) || !currentUser) return;

  const senderDisplayName = myProfileData.name || currentUser.displayName || "مستخدم";
  const payload = {
    text,
    senderUid: currentUser.uid,
    senderName: senderDisplayName,
    timestamp: serverTimestamp()
  };

  if (replyingTo) {
    payload.replyTo = replyingTo;
  }

  if (pendingImageBase64) {
    payload.image = pendingImageBase64;
    payload.viewOnce = viewOnceCheckbox.checked;
  }

  messageInput.value = "";
  clearReply();
  clearPendingImage();
  emojiPicker.classList.add("hidden");

  await push(ref(db, getCurrentChatPath()), payload);
});
