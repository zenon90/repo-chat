import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, push, onValue, update, remove, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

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
const storage = getStorage(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

let currentUser = null;
let currentUserData = null;
let officialAdminUid = null;
let isOfficialAdmin = false;
let currentChatId = "global_group";
let unsubscribeChat = null;
let soundEnabled = true;
let initialLoadDone = false;
let newAvatarDataUrl = null;

const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const bannedScreen = document.getElementById("banned-screen");
const messagesContainer = document.getElementById("messages-container");
const messageInput = document.getElementById("message-input");
const authErrorBox = document.getElementById("auth-error-box");
const adminOpenBtn = document.getElementById("admin-open-btn");
const clearChatBtn = document.getElementById("clear-chat-btn");

function playNotificationSound() {
    if (!soundEnabled) return;
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(660, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
    } catch (e) {}
}

function showAuthError(error) {
    authErrorBox.classList.remove("hidden");
    let msg = "تعذر تسجيل الدخول: " + error.message;
    if (error.code === "auth/unauthorized-domain") {
        msg = "هذا النطاق (" + window.location.hostname + ") غير مضاف في Firebase. أضفه من: Authentication -> Settings -> Authorized domains.";
    } else if (error.code === "auth/operation-not-allowed") {
        msg = "تسجيل الدخول عبر جوجل غير مفعل في Firebase. فعّله من: Authentication -> Sign-in method -> Google.";
    }
    authErrorBox.textContent = msg;
}

// تسجيل الدخول
document.getElementById("google-login-btn").addEventListener("click", async () => {
    authErrorBox.classList.add("hidden");
    if (window.location.protocol === "file:") {
        authErrorBox.classList.remove("hidden");
        authErrorBox.textContent = "يرجى فتح الموقع عبر رابط استضافة (مثل GitHub Pages) وليس كملف محلي.";
        return;
    }
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        if (error.code === "auth/popup-blocked") {
            signInWithRedirect(auth, provider).catch(showAuthError);
        } else {
            showAuthError(error);
        }
    }
});

getRedirectResult(auth).catch((err) => {
    if (err) showAuthError(err);
});

function handleLogout() {
    signOut(auth);
}
document.getElementById("logout-btn").addEventListener("click", handleLogout);
document.getElementById("banned-logout-btn").addEventListener("click", handleLogout);

// صوت الإشعارات
document.getElementById("sound-toggle-btn").addEventListener("click", (e) => {
    soundEnabled = !soundEnabled;
    e.currentTarget.innerHTML = soundEnabled
        ? '<i class="fas fa-volume-up"></i>'
        : '<i class="fas fa-volume-mute"></i>';
});

// مراقبة المطور الرسمي
function watchOfficialAdmin() {
    onValue(ref(db, "config/officialAdminUid"), (snap) => {
        officialAdminUid = snap.val();
        updateAdminVisibility();
    });
}

function updateAdminVisibility() {
    if (!currentUser) return;
    if (!officialAdminUid) {
        // لم يتم حجز حساب المطور بعد -> الأيقونة تظهر للجميع حتى يدخل المطور كلمة المرور
        adminOpenBtn.classList.remove("hidden");
        isOfficialAdmin = false;
        clearChatBtn.classList.add("hidden");
    } else if (officialAdminUid === currentUser.uid) {
        // هذا هو حساب المطور الرسمي -> تظهر له الأيقونة والصلاحيات
        adminOpenBtn.classList.remove("hidden");
        isOfficialAdmin = true;
        clearChatBtn.classList.remove("hidden");
    } else {
        // مستخدم عادي -> تختفي أيقونة المطور تماماً
        adminOpenBtn.classList.add("hidden");
        isOfficialAdmin = false;
        clearChatBtn.classList.add("hidden");
    }
}

onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        watchOfficialAdmin();

        const userRef = ref(db, `users/${user.uid}`);
        const snapshot = await get(userRef);

        if (!snapshot.exists()) {
            await set(userRef, {
                uid: user.uid,
                name: user.displayName || "مستخدم جديد",
                email: user.email || "",
                photo: user.photoURL || "",
                banned: false,
                joinedGroup: true,
                lastSeen: Date.now()
            });
        }

        onValue(userRef, (snap) => {
            const data = snap.val();
            if (!data) {
                signOut(auth);
                return;
            }
            currentUserData = data;
            if (data.banned) {
                authScreen.classList.add("hidden");
                appScreen.classList.add("hidden");
                bannedScreen.classList.remove("hidden");
            } else {
                bannedScreen.classList.add("hidden");
                authScreen.classList.add("hidden");
                appScreen.classList.remove("hidden");
                document.getElementById("my-avatar").src = data.photo || "https://ui-avatars.com/api/?background=7b2cbf&color=fff&name=" + encodeURIComponent(data.name);
                document.getElementById("my-name").textContent = data.name;
            }
        });

        loadUsersList();
        switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
    } else {
        currentUser = null;
        currentUserData = null;
        appScreen.classList.add("hidden");
        bannedScreen.classList.add("hidden");
        authScreen.classList.remove("hidden");
    }
});

function loadUsersList() {
    onValue(ref(db, "users"), (snapshot) => {
        const usersContainer = document.getElementById("users-container");
        const adminUsersContainer = document.getElementById("admin-users-container");
        usersContainer.innerHTML = "";
        adminUsersContainer.innerHTML = "";

        let count = 0;
        snapshot.forEach((child) => {
            const u = child.val();
            count++;

            if (currentUser && u.uid !== currentUser.uid && !u.banned) {
                const card = document.createElement("div");
                card.className = "chat-card";
                const avatar = u.photo || "https://ui-avatars.com/api/?background=7b2cbf&color=fff&name=" + encodeURIComponent(u.name);
                card.innerHTML = `
                    <img src="${avatar}" alt="">
                    <div class="chat-info">
                        <h4>${u.name}</h4>
                        <p>محادثة خاصة</p>
                    </div>
                `;
                card.addEventListener("click", () => {
                    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
                    card.classList.add("active");
                    const privateId = [currentUser.uid, u.uid].sort().join("_");
                    switchChat(privateId, u.name, "محادثة خاصة");
                });
                usersContainer.appendChild(card);
            }

            const row = document.createElement("div");
            row.className = "admin-user-row";
            row.innerHTML = `
                <div style="overflow:hidden;">
                    <strong>${u.name}</strong><br>
                    <small style="color:#b892ff">${u.email}</small>
                </div>
                <div style="flex-shrink:0;">
                    ${u.banned
                        ? `<button type="button" class="unban-btn" data-uid="${u.uid}" data-action="unban">رفع الحظر</button>`
                        : `<button type="button" class="ban-btn" data-uid="${u.uid}" data-action="ban">حظر</button>`
                    }
                    <button type="button" class="del-btn" data-uid="${u.uid}" data-action="delete">حذف</button>
                </div>
            `;
            adminUsersContainer.appendChild(row);
        });

        document.getElementById("total-users-count").textContent = count;

        adminUsersContainer.querySelectorAll("button").forEach(btn => {
            btn.addEventListener("click", () => {
                const uid = btn.getAttribute("data-uid");
                const action = btn.getAttribute("data-action");
                if (action === "ban") update(ref(db, `users/${uid}`), { banned: true });
                else if (action === "unban") update(ref(db, `users/${uid}`), { banned: false });
                else if (action === "delete" && confirm("هل تريد حذف هذا الحساب نهائياً؟")) {
                    remove(ref(db, `users/${uid}`));
                }
            });
        });
    });
}

document.getElementById("btn-global-chat").addEventListener("click", (e) => {
    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
    e.currentTarget.classList.add("active");
    switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
});

function switchChat(chatId, title, desc) {
    currentChatId = chatId;
    initialLoadDone = false;
    document.getElementById("current-chat-name").textContent = title;
    document.getElementById("current-chat-desc").textContent = desc;
    messagesContainer.innerHTML = "";

    if (unsubscribeChat) unsubscribeChat();

    const msgsRef = ref(db, `messages/${chatId}`);
    unsubscribeChat = onValue(msgsRef, (snapshot) => {
        if (currentChatId !== chatId) return;
        messagesContainer.innerHTML = "";
        let lastMsg = null;

        snapshot.forEach((child) => {
            const msg = child.val();
            msg.key = child.key;
            lastMsg = msg;
            renderMessage(msg);
        });

        if (initialLoadDone && lastMsg && currentUser && lastMsg.senderId !== currentUser.uid) {
            playNotificationSound();
        }
        initialLoadDone = true;
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
}

function renderMessage(msg) {
    const isMine = currentUser && msg.senderId === currentUser.uid;
    const canDelete = isMine || isOfficialAdmin;
    const div = document.createElement("div");
    div.className = `message-card ${isMine ? "mine" : ""}`;

    let bodyHTML = "";
    if (msg.type === "text") {
        const p = document.createElement("p");
        p.textContent = msg.text;
        bodyHTML = p.outerHTML;
    } else if (msg.type === "image") {
        bodyHTML = `<img src="${msg.mediaUrl}" alt="صورة">`;
    } else if (msg.type === "video") {
        bodyHTML = `<video src="${msg.mediaUrl}" controls></video>`;
    } else if (msg.type === "audio") {
        bodyHTML = `<audio src="${msg.mediaUrl}" controls></audio>`;
    }

    div.innerHTML = `
        <div class="msg-header">
            <span class="msg-sender">${isMine ? "أنت" : msg.senderName}</span>
            ${canDelete ? `<button type="button" class="msg-del-btn" title="حذف الرسالة"><i class="fas fa-trash"></i></button>` : ""}
        </div>
        ${bodyHTML}
    `;

    if (canDelete) {
        div.querySelector(".msg-del-btn").addEventListener("click", () => {
            remove(ref(db, `messages/${currentChatId}/${msg.key}`));
        });
    }

    messagesContainer.appendChild(div);
}

// إرسال رسالة نصية
function sendTextMessage() {
    if (!currentUser) return;
    const text = messageInput.value.trim();
    if (!text) return;

    const senderName = (currentUserData && currentUserData.name) || currentUser.displayName || "مستخدم";
    push(ref(db, `messages/${currentChatId}`), {
        senderId: currentUser.uid,
        senderName: senderName,
        type: "text",
        text: text,
        timestamp: Date.now()
    });
    messageInput.value = "";
    messageInput.focus();
}

document.getElementById("send-btn").addEventListener("click", sendTextMessage);
messageInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        sendTextMessage();
    }
});

// مسح المحادثة للمطور
clearChatBtn.addEventListener("click", () => {
    if (isOfficialAdmin && confirm("هل تريد مسح جميع الرسائل في هذه المحادثة؟")) {
        remove(ref(db, `messages/${currentChatId}`));
    }
});

// تحويل الملفات الصغيرة كبديل تلقائي في حال عدم تفعيل Storage
function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function compressImageToDataUrl(file, maxSize = 600) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                let w = img.width;
                let h = img.height;
                if (w > maxSize || h > maxSize) {
                    if (w > h) { h = Math.round((h * maxSize) / w); w = maxSize; }
                    else { w = Math.round((w * maxSize) / h); h = maxSize; }
                }
                canvas.width = w;
                canvas.height = h;
                canvas.getContext("2d").drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL("image/jpeg", 0.72));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// رفع صور وفيديو وصوت
const fileInput = document.getElementById("file-input");
document.getElementById("attach-btn").addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    let type = "image";
    if (file.type.startsWith("video/")) type = "video";
    else if (file.type.startsWith("audio/")) type = "audio";

    await uploadMediaAndSend(file, type);
    fileInput.value = "";
});

async function uploadMediaAndSend(fileBlob, type) {
    if (!currentUser) return;
    const senderName = (currentUserData && currentUserData.name) || currentUser.displayName || "مستخدم";

    try {
        const fileRef = storageRef(storage, `chat_media/${currentChatId}/${Date.now()}_${fileBlob.name || "voice.webm"}`);
        await uploadBytes(fileRef, fileBlob);
        const url = await getDownloadURL(fileRef);

        await push(ref(db, `messages/${currentChatId}`), {
            senderId: currentUser.uid,
            senderName: senderName,
            type: type,
            mediaUrl: url,
            timestamp: Date.now()
        });
    } catch (err) {
        // خطة بديلة تلقائية للصور والصوتيات الصغيرة إذا لم يكن Firebase Storage مفعّلاً بعد
        try {
            if (type === "image") {
                const compressedUrl = await compressImageToDataUrl(fileBlob, 650);
                await push(ref(db, `messages/${currentChatId}`), {
                    senderId: currentUser.uid,
                    senderName: senderName,
                    type: "image",
                    mediaUrl: compressedUrl,
                    timestamp: Date.now()
                });
                return;
            } else if (type === "audio" && fileBlob.size <= 1500000) {
                const audioDataUrl = await fileToDataUrl(fileBlob);
                await push(ref(db, `messages/${currentChatId}`), {
                    senderId: currentUser.uid,
                    senderName: senderName,
                    type: "audio",
                    mediaUrl: audioDataUrl,
                    timestamp: Date.now()
                });
                return;
            }
        } catch (fallbackErr) {}

        alert("فشل رفع الملف. يرجى تفعيل Firebase Storage وضبط قواعد الأمان (Rules) في مشروعك.");
    }
}

// تسجيل رسالة صوتية
let mediaRecorder = null;
let audioChunks = [];
const recordBtn = document.getElementById("record-btn");

recordBtn.addEventListener("click", async () => {
    if (!mediaRecorder || mediaRecorder.state === "inactive") {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];

            mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) audioChunks.push(e.data);
            };

            mediaRecorder.onstop = async () => {
                const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
                await uploadMediaAndSend(audioBlob, "audio");
                stream.getTracks().forEach(t => t.stop());
            };

            mediaRecorder.start();
            recordBtn.classList.add("recording");
        } catch (err) {
            alert("يرجى السماح بالوصول إلى الميكروفون.");
        }
    } else {
        mediaRecorder.stop();
        recordBtn.classList.remove("recording");
    }
});

// ==========================================
// تعديل الملف الشخصي وتغيير الصورة
// ==========================================
const profileModal = document.getElementById("profile-modal");
const avatarFileInput = document.getElementById("avatar-file-input");
const editAvatarPreview = document.getElementById("edit-avatar-preview");
const editNameInput = document.getElementById("edit-name-input");

document.getElementById("profile-open-btn").addEventListener("click", () => {
    if (!currentUserData) return;
    newAvatarDataUrl = null;
    editNameInput.value = currentUserData.name || "";
    editAvatarPreview.src = currentUserData.photo || "https://ui-avatars.com/api/?background=7b2cbf&color=fff&name=" + encodeURIComponent(currentUserData.name || "U");
    profileModal.classList.remove("hidden");
});

document.getElementById("close-profile-btn").addEventListener("click", () => {
    profileModal.classList.add("hidden");
});

document.getElementById("choose-avatar-btn").addEventListener("click", () => {
    avatarFileInput.click();
});

avatarFileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
        newAvatarDataUrl = await compressImageToDataUrl(file, 220);
        editAvatarPreview.src = newAvatarDataUrl;
    } catch (err) {
        alert("تعذر قراءة الصورة المختارة.");
    }
});

document.getElementById("save-profile-btn").addEventListener("click", async () => {
    if (!currentUser) return;
    const newName = editNameInput.value.trim();
    if (!newName) {
        alert("يرجى إدخال الاسم.");
        return;
    }

    const updates = { name: newName };
    if (newAvatarDataUrl) {
        updates.photo = newAvatarDataUrl;
    }

    await update(ref(db, `users/${currentUser.uid}`), updates);
    profileModal.classList.add("hidden");
});

// ==========================================
// لوحة تحكم المطور وحفظ الحساب الرسمي
// ==========================================
const adminModal = document.getElementById("admin-modal");

adminOpenBtn.addEventListener("click", () => {
    if (isOfficialAdmin) {
        document.getElementById("admin-login-section").classList.add("hidden");
        document.getElementById("admin-dashboard-section").classList.remove("hidden");
    } else {
        document.getElementById("admin-login-section").classList.remove("hidden");
        document.getElementById("admin-dashboard-section").classList.add("hidden");
    }
    adminModal.classList.remove("hidden");
});

document.getElementById("close-admin-btn").addEventListener("click", () => {
    adminModal.classList.add("hidden");
});

document.getElementById("admin-verify-btn").addEventListener("click", async () => {
    const pass = document.getElementById("admin-pass-input").value;
    if (pass === "zenfar135792468") {
        // حفظ هذا الحساب كالمطور الرسمي في قاعدة البيانات ليختفي الزر لدى باقي المستخدمين
        await set(ref(db, "config/officialAdminUid"), currentUser.uid);
        isOfficialAdmin = true;
        document.getElementById("admin-login-section").classList.add("hidden");
        document.getElementById("admin-dashboard-section").classList.remove("hidden");
    } else {
        alert("كلمة المرور غير صحيحة!");
    }
});
