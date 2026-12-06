import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  arrayUnion,
  getDocs
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// استبدل هذه البيانات ببيانات مشروعك من لوحة تحكم Firebase
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

// البريد الإلكتروني المحدد للمطور
const DEVELOPER_EMAIL = "charlotte.zenitsu@gmail.com";

// عناصر الواجهة
const authScreen = document.getElementById("auth-screen");
const chatScreen = document.getElementById("chat-screen");
const emailInput = document.getElementById("email-input");
const passwordInput = document.getElementById("password-input");
const loginBtn = document.getElementById("login-btn");
const signupBtn = document.getElementById("signup-btn");
const logoutBtn = document.getElementById("logout-btn");
const authError = document.getElementById("auth-error");

const currentUserEmailSpan = document.getElementById("current-user-email");
const devBadge = document.getElementById("dev-badge");
const openAdminBtn = document.getElementById("open-admin-btn");
const messagesList = document.getElementById("messages-list");

const attachBtn = document.getElementById("attach-btn");
const mediaInput = document.getElementById("media-input");
const attachmentPreview = document.getElementById("attachment-preview");
const selectedCountSpan = document.getElementById("selected-count");
const previewThumbnails = document.getElementById("preview-thumbnails");
const viewOnceCheckbox = document.getElementById("view-once-checkbox");
const clearAttachmentsBtn = document.getElementById("clear-attachments-btn");

const recordBtn = document.getElementById("record-btn");
const recordingBar = document.getElementById("recording-bar");
const recordingTimer = document.getElementById("recording-timer");
const audioViewOnceCheckbox = document.getElementById("audio-view-once-checkbox");
const cancelRecBtn = document.getElementById("cancel-rec-btn");
const sendRecBtn = document.getElementById("send-rec-btn");

const messageInput = document.getElementById("message-input");
const sendBtn = document.getElementById("send-btn");

const adminModal = document.getElementById("admin-modal");
const closeAdminBtn = document.getElementById("close-admin-btn");
const adminUsersList = document.getElementById("admin-users-list");
const adminMessagesList = document.getElementById("admin-messages-list");
const deleteAllMsgsBtn = document.getElementById("delete-all-msgs-btn");

const mediaViewerModal = document.getElementById("media-viewer-modal");
const viewerTitle = document.getElementById("viewer-title");
const viewerBody = document.getElementById("viewer-body");
const saveMediaBtn = document.getElementById("save-media-btn");
const closeViewerBtn = document.getElementById("close-viewer-btn");

let currentUser = null;
let isDeveloper = false;
let selectedFiles = [];
let mediaRecorder = null;
let audioChunks = [];
let recInterval = null;
let recSeconds = 0;
let currentViewingMedia = null;

// التحقق من هوية المطور
function checkIsDeveloper(email) {
  return email && email.toLowerCase().trim() === DEVELOPER_EMAIL.toLowerCase();
}

// تسجيل الدخول وإنشاء الحساب
loginBtn.addEventListener("click", async () => {
  authError.textContent = "";
  try {
    await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
  } catch (err) {
    authError.textContent = "خطأ في تسجيل الدخول: " + err.message;
  }
});

signupBtn.addEventListener("click", async () => {
  authError.textContent = "";
  try {
    const cred = await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
    await setDoc(doc(db, "users", cred.user.uid), {
      email: cred.user.email,
      banned: false,
      role: checkIsDeveloper(cred.user.email) ? "developer" : "user",
      createdAt: serverTimestamp()
    });
  } catch (err) {
    authError.textContent = "خطأ في إنشاء الحساب: " + err.message;
  }
});

logoutBtn.addEventListener("click", () => signOut(auth));

// مراقبة حالة المستخدم
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentUser = null;
    isDeveloper = false;
    authScreen.classList.add("active");
    chatScreen.classList.remove("active");
    return;
  }

  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    await setDoc(userRef, {
      email: user.email,
      banned: false,
      role: checkIsDeveloper(user.email) ? "developer" : "user",
      createdAt: serverTimestamp()
    });
  } else if (userSnap.data().banned && !checkIsDeveloper(user.email)) {
    alert("تم حظر حسابك من قبل المطور.");
    await signOut(auth);
    return;
  }

  currentUser = user;
  isDeveloper = checkIsDeveloper(user.email);

  currentUserEmailSpan.textContent = user.email;
  devBadge.classList.toggle("hidden", !isDeveloper);
  openAdminBtn.classList.toggle("hidden", !isDeveloper);

  authScreen.classList.remove("active");
  chatScreen.classList.add("active");

  listenToMessages();
  if (isDeveloper) {
    listenToAdminData();
  }
});

// اختيار أكثر من صورة أو فيديو
attachBtn.addEventListener("click", () => mediaInput.click());

mediaInput.addEventListener("change", (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;
  selectedFiles = [...selectedFiles, ...files];
  renderAttachmentPreview();
  mediaInput.value = "";
});

function renderAttachmentPreview() {
  if (!selectedFiles.length) {
    attachmentPreview.classList.add("hidden");
    previewThumbnails.innerHTML = "";
    return;
  }
  attachmentPreview.classList.remove("hidden");
  selectedCountSpan.textContent = `${selectedFiles.length} ملفات محددة`;
  previewThumbnails.innerHTML = "";

  selectedFiles.forEach((file) => {
    const url = URL.createObjectURL(file);
    if (file.type.startsWith("video/")) {
      const vid = document.createElement("video");
      vid.src = url;
      vid.className = "preview-thumb";
      previewThumbnails.appendChild(vid);
    } else {
      const img = document.createElement("img");
      img.src = url;
      img.className = "preview-thumb";
      previewThumbnails.appendChild(img);
    }
  });
}

clearAttachmentsBtn.addEventListener("click", () => {
  selectedFiles = [];
  viewOnceCheckbox.checked = false;
  renderAttachmentPreview();
});

// تسجيل رسالة صوتية
recordBtn.addEventListener("click", async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];
    recSeconds = 0;

    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.start();
    recordingBar.classList.remove("hidden");
    recordingTimer.textContent = "00:00";

    recInterval = setInterval(() => {
      recSeconds++;
      const mins = String(Math.floor(recSeconds / 60)).padStart(2, "0");
      const secs = String(recSeconds % 60).padStart(2, "0");
      recordingTimer.textContent = `${mins}:${secs}`;
    }, 1000);
  } catch (err) {
    alert("تعذر الوصول إلى الميكروفون: " + err.message);
  }
});

function stopRecordingCleanup() {
  clearInterval(recInterval);
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    mediaRecorder.stop();
    mediaRecorder.stream.getTracks().forEach((t) => t.stop());
  }
  recordingBar.classList.add("hidden");
}

cancelRecBtn.addEventListener("click", () => {
  audioChunks = [];
  stopRecordingCleanup();
});

sendRecBtn.addEventListener("click", () => {
  if (!mediaRecorder) return;
  const isViewOnce = audioViewOnceCheckbox.checked;

  mediaRecorder.onstop = async () => {
    const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
    const fileName = `audio_${Date.now()}.webm`;
    const storageRef = ref(storage, `chat_media/${currentUser.uid}/${fileName}`);
    await uploadBytes(storageRef, audioBlob);
    const downloadURL = await getDownloadURL(storageRef);

    await addDoc(collection(db, "messages"), {
      senderId: currentUser.uid,
      senderEmail: currentUser.email,
      text: "",
      media: [{ url: downloadURL, type: "audio", name: fileName }],
      viewOnce: isViewOnce,
      viewedBy: [],
      createdAt: serverTimestamp()
    });

    audioViewOnceCheckbox.checked = false;
  };

  stopRecordingCleanup();
});

// إرسال رسالة نصية أو وسائط متعددة
sendBtn.addEventListener("click", sendMessage);
messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendMessage();
});

async function sendMessage() {
  const text = messageInput.value.trim();
  if (!text && !selectedFiles.length) return;

  sendBtn.disabled = true;
  try {
    const uploadedMedia = [];
    for (const file of selectedFiles) {
      const fileName = `${Date.now()}_${file.name}`;
      const storageRef = ref(storage, `chat_media/${currentUser.uid}/${fileName}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      const type = file.type.startsWith("video/") ? "video" : "image";
      uploadedMedia.push({ url, type, name: file.name });
    }

    await addDoc(collection(db, "messages"), {
      senderId: currentUser.uid,
      senderEmail: currentUser.email,
      text,
      media: uploadedMedia,
      viewOnce: viewOnceCheckbox.checked,
      viewedBy: [],
      createdAt: serverTimestamp()
    });

    messageInput.value = "";
    selectedFiles = [];
    viewOnceCheckbox.checked = false;
    renderAttachmentPreview();
  } catch (err) {
    alert("فشل إرسال الرسالة: " + err.message);
  } finally {
    sendBtn.disabled = false;
  }
}

// الاستماع للرسائل وعرضها
function listenToMessages() {
  const q = query(collection(db, "messages"), orderBy("createdAt", "asc"));
  onSnapshot(q, (snapshot) => {
    messagesList.innerHTML = "";
    snapshot.forEach((docSnap) => {
      const msg = { id: docSnap.id, ...docSnap.data() };
      renderMessage(msg);
    });
    messagesList.scrollTop = messagesList.scrollHeight;
  });
}

function renderMessage(msg) {
  const isOwn = msg.senderId === currentUser.uid;
  const div = document.createElement("div");
  div.className = `message ${isOwn ? "own" : ""}`;

  const header = document.createElement("div");
  header.className = "msg-sender";
  header.innerHTML = `<span>${msg.senderEmail}</span>`;

  // زر حذف سريع للمطور داخل الدردشة
  if (isDeveloper) {
    const delBtn = document.createElement("button");
    delBtn.textContent = "حذف";
    delBtn.className = "small-save-btn";
    delBtn.onclick = () => deleteDoc(doc(db, "messages", msg.id));
    header.appendChild(delBtn);
  }
  div.appendChild(header);

  if (msg.text) {
    const p = document.createElement("p");
    p.textContent = msg.text;
    div.appendChild(p);
  }

  if (msg.media && msg.media.length > 0) {
    const alreadyViewed = msg.viewedBy && msg.viewedBy.includes(currentUser.uid);

    if (msg.viewOnce) {
      const box = document.createElement("div");
      box.className = `view-once-box ${alreadyViewed && !isDeveloper ? "opened" : ""}`;

      if (alreadyViewed && !isDeveloper) {
        box.innerHTML = `<span>🚫 تم فتح الوسائط (مشاهدة مرة واحدة)</span>`;
      } else {
        box.innerHTML = `<span>🔥 اضغط للمشاهدة مرة واحدة (${msg.media.length} ملف)</span>`;
        box.onclick = async () => {
          if (!isDeveloper) {
            await updateDoc(doc(db, "messages", msg.id), {
              viewedBy: arrayUnion(currentUser.uid)
            });
          }
          openMediaViewer(msg.media[0], msg.media);
        };
      }
      div.appendChild(box);
    } else {
      const grid = document.createElement("div");
      grid.className = "msg-media-grid";

      msg.media.forEach((item) => {
        const wrapper = document.createElement("div");

        if (item.type === "image") {
          const img = document.createElement("img");
          img.src = item.url;
          img.className = "msg-media-item";
          img.onclick = () => openMediaViewer(item);
          wrapper.appendChild(img);
        } else if (item.type === "video") {
          const vid = document.createElement("video");
          vid.src = item.url;
          vid.controls = true;
          vid.className = "msg-media-item";
          wrapper.appendChild(vid);
        } else if (item.type === "audio") {
          const audio = document.createElement("audio");
          audio.src = item.url;
          audio.controls = true;
          wrapper.appendChild(audio);
        }

        // زر حفظ مباشر لكل وسائط مفتوحة
        const actionsRow = document.createElement("div");
        actionsRow.className = "media-actions-row";
        const saveBtn = document.createElement("button");
        saveBtn.className = "small-save-btn";
        saveBtn.textContent = "حفظ ⬇️";
        saveBtn.onclick = () => downloadMediaFile(item.url, item.name || "media_file");
        actionsRow.appendChild(saveBtn);
        wrapper.appendChild(actionsRow);

        grid.appendChild(wrapper);
      });

      div.appendChild(grid);
    }
  }

  messagesList.appendChild(div);
}

// عارض الوسائط وحفظها في الجهاز
function openMediaViewer(firstItem, allItems = [firstItem]) {
  currentViewingMedia = firstItem;
  viewerTitle.textContent = firstItem.name || "معاينة الوسائط";
  viewerBody.innerHTML = "";

  allItems.forEach((item) => {
    if (item.type === "image") {
      const img = document.createElement("img");
      img.src = item.url;
      viewerBody.appendChild(img);
    } else if (item.type === "video") {
      const vid = document.createElement("video");
      vid.src = item.url;
      vid.controls = true;
      vid.autoplay = true;
      viewerBody.appendChild(vid);
    } else if (item.type === "audio") {
      const audio = document.createElement("audio");
      audio.src = item.url;
      audio.controls = true;
      audio.autoplay = true;
      viewerBody.appendChild(audio);
    }
  });

  mediaViewerModal.classList.remove("hidden");
}

saveMediaBtn.addEventListener("click", () => {
  if (!currentViewingMedia) return;
  downloadMediaFile(currentViewingMedia.url, currentViewingMedia.name || "downloaded_media");
});

closeViewerBtn.addEventListener("click", () => {
  mediaViewerModal.classList.add("hidden");
  viewerBody.innerHTML = "";
});

async function downloadMediaFile(url, filename) {
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(blobUrl);
  } catch (err) {
    window.open(url, "_blank");
  }
}

// لوحة تحكم المطور (charlotte.zenitsu@gmail.com)
openAdminBtn.addEventListener("click", () => adminModal.classList.remove("hidden"));
closeAdminBtn.addEventListener("click", () => adminModal.classList.add("hidden"));

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

function listenToAdminData() {
  // مراقبة جميع الحسابات
  onSnapshot(collection(db, "users"), (snap) => {
    adminUsersList.innerHTML = "";
    snap.forEach((userDoc) => {
      const u = userDoc.data();
      const item = document.createElement("div");
      item.className = "admin-item";
      item.innerHTML = `
        <div>
          <strong>${u.email}</strong>
          <div style="font-size:0.8rem;color:#94a3b8;">الحالة: ${u.banned ? "محظور 🚫" : "نشط ✅"}</div>
        </div>
      `;

      if (!checkIsDeveloper(u.email)) {
        const actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.gap = "0.5rem";

        const banBtn = document.createElement("button");
        banBtn.className = u.banned ? "primary-btn" : "danger-btn";
        banBtn.textContent = u.banned ? "فك الحظر" : "حظر الحساب";
        banBtn.onclick = () => updateDoc(doc(db, "users", userDoc.id), { banned: !u.banned });

        const delUserBtn = document.createElement("button");
        delUserBtn.className = "secondary-btn";
        delUserBtn.textContent = "حذف سجل الحساب";
        delUserBtn.onclick = () => deleteDoc(doc(db, "users", userDoc.id));

        actions.appendChild(banBtn);
        actions.appendChild(delUserBtn);
        item.appendChild(actions);
      }

      adminUsersList.appendChild(item);
    });
  });

  // مراقبة جميع الرسائل
  onSnapshot(query(collection(db, "messages"), orderBy("createdAt", "desc")), (snap) => {
    adminMessagesList.innerHTML = "";
    snap.forEach((msgDoc) => {
      const m = msgDoc.data();
      const item = document.createElement("div");
      item.className = "admin-item";
      item.innerHTML = `
        <div>
          <strong>${m.senderEmail}</strong>
          <div style="font-size:0.85rem;">${m.text || "[وسائط مرفقة]"}</div>
        </div>
      `;
      const delBtn = document.createElement("button");
      delBtn.className = "danger-btn";
      delBtn.textContent = "حذف الرسالة";
      delBtn.onclick = () => deleteDoc(doc(db, "messages", msgDoc.id));

      item.appendChild(delBtn);
      adminMessagesList.appendChild(item);
    });
  });
}

deleteAllMsgsBtn.addEventListener("click", async () => {
  if (!isDeveloper) return;
  if (!confirm("هل أنت متأكد من حذف جميع الرسائل نهائياً؟")) return;
  const snap = await getDocs(collection(db, "messages"));
  const deletions = snap.docs.map((d) => deleteDoc(doc(db, "messages", d.id)));
  await Promise.all(deletions);
});
