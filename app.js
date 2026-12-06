import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getDatabase, ref, set, push, onValue, update, remove, get } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

// إعدادات Firebase الخاصة بمشروع Zeus
const firebaseConfig = {
  apiKey: "AIzaSyDT2mRJMIMIIZcmSpHgxP8-2jbEqxi67cA",
  authDomain: "zeus-5f91e.firebaseapp.com",
  databaseURL: "https://zeus-5f91e-default-rtdb.firebaseio.com/",
  projectId: "zeus-5f91e",
  storageBucket: "zeus-5f91e.firebasestorage.app",
  messagingSenderId: "999287426792",
  appId: "1:999287426792:web:404176f96c9c812d62435d",
  measurementId: "G-YNC32L05HV"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const storage = getStorage(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

let currentUser = null;
let currentUserData = null;
let currentChatId = "global_group";
let isAdminVerified = false;
let soundEnabled = true;
let isInitialMessagesLoad = true;
let unsubscribeMessages = null;

// عناصر الواجهة
const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const bannedScreen = document.getElementById("banned-screen");
const messagesContainer = document.getElementById("messages-container");
const messageInput = document.getElementById("message-input");
const authErrorMsg = document.getElementById("auth-error-msg");

// دالة عرض أخطاء تسجيل الدخول بوضوح
function showAuthError(error) {
    authErrorMsg.classList.remove("hidden");
    if (error.code === "auth/unauthorized-domain") {
        authErrorMsg.innerHTML = `خطأ: النطاق الحالي (<strong>${window.location.hostname}</strong>) غير مصرح به في Firebase.<br>أضفه في: Firebase Console &gt; Authentication &gt; Settings &gt; Authorized domains.`;
    } else if (error.code === "auth/operation-not-allowed") {
        authErrorMsg.innerHTML = `خطأ: تسجيل الدخول عبر Google غير مفعّل في Firebase Console &gt; Authentication &gt; Sign-in method.`;
    } else {
        authErrorMsg.textContent = `خطأ (${error.code || 'Error'}): ${error.message}`;
    }
}

// معالجة نتيجة إعادة التوجيه (Redirect) إن وجدت
getRedirectResult(auth).catch((error) => {
    if (error) showAuthError(error);
});

// تسجيل الدخول بجوجل (مع بديل تلقائي إذا حظر المتصفح النوافذ المنبثقة)
document.getElementById("google-login-btn").addEventListener("click", async () => {
    authErrorMsg.classList.add("hidden");
    try {
        await signInWithPopup(auth, provider);
    } catch (err) {
        if (err.code === "auth/popup-blocked" || err.code === "auth/cancelled-popup-request") {
            signInWithRedirect(auth, provider).catch(showAuthError);
        } else {
            showAuthError(err);
        }
    }
});

// تسجيل الخروج
window.logout = () => signOut(auth);
document.getElementById("logout-btn").addEventListener("click", window.logout);

// توليد نغمة تنبيه صوتية مدمجة (Web Audio API)
function playNotificationSound() {
    if (!soundEnabled) return;
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
    } catch (e) {}
}

// زر تفعيل/كتم صوت الإشعارات
const soundToggleBtn = document.getElementById("sound-toggle-btn");
soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.classList.toggle("muted", !soundEnabled);
    soundToggleBtn.innerHTML = soundEnabled ? '<i class="fas fa-volume-up"></i>' : '<i class="fas fa-volume-mute"></i>';
});

// مراقبة حالة المستخدم
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        const userRef = ref(db, `users/${user.uid}`);
        const snapshot = await get(userRef);

        if (!snapshot.exists()) {
            await set(userRef, {
                uid: user.uid,
                name: user.displayName || "عضو Zeus",
                email: user.email,
                photo: user.photoURL || "https://via.placeholder.com/80/7b2cbf/ffffff?text=Z",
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
                initAppUI(data);
            }
        });
    } else {
        currentUser = null;
        currentUserData = null;
        appScreen.classList.add("hidden");
        bannedScreen.classList.add("hidden");
        authScreen.classList.remove("hidden");
    }
});

let uiInitialized = false;
function initAppUI(userData) {
    document.getElementById("my-avatar").src = userData.photo || "https://via.placeholder.com/50/7b2cbf/ffffff?text=Z";
    document.getElementById("my-name").textContent = userData.name;
    if (!uiInitialized) {
        uiInitialized = true;
        loadUsersList();
        switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
    }
}

// تحميل قائمة المستخدمين للدردشة الخاصة ولوحة التحكم
function loadUsersList() {
    const usersRef = ref(db, "users");
    onValue(usersRef, (snapshot) => {
        const usersContainer = document.getElementById("users-container");
        const adminUsersContainer = document.getElementById("admin-users-container");
        usersContainer.innerHTML = "";
        adminUsersContainer.innerHTML = "";

        let count = 0;
        snapshot.forEach((child) => {
            const u = child.val();
            count++;

            if (u.uid !== currentUser.uid && !u.banned) {
                const card = document.createElement("div");
                card.className = "chat-card";
                card.innerHTML = `
                    <img src="${u.photo || 'https://via.placeholder.com/50/7b2cbf/ffffff?text=U'}" alt="">
                    <div class="chat-info">
                        <h4>${u.name}</h4>
                        <p>محادثة خاصة</p>
                    </div>
                `;
                card.onclick = () => {
                    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
                    card.classList.add("active");
                    const privateId = [currentUser.uid, u.uid].sort().join("_");
                    switchChat(privateId, u.name, "محادثة خاصة");
                };
                usersContainer.appendChild(card);
            }

            const adminRow = document.createElement("div");
            adminRow.className = "admin-user-row";
            adminRow.innerHTML = `
                <div>
                    <strong>${u.name}</strong> <br>
                    <small style="color:#b892ff">${u.email}</small>
                </div>
                <div>
                    ${u.banned 
                        ? `<button class="unban-btn" onclick="toggleBan('${u.uid}', false)">رفع الحظر</button>`
                        : `<button class="ban-btn" onclick="toggleBan('${u.uid}', true)">حظر</button>`
                    }
                    <button class="del-btn" onclick="deleteUserAccount('${u.uid}')">حذف</button>
                </div>
            `;
            adminUsersContainer.appendChild(adminRow);
        });
        document.getElementById("total-users-count").textContent = count;
    });
}

// التبديل بين الجروب العام والمحادثات الخاصة
document.getElementById("btn-global-chat").addEventListener("click", (e) => {
    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
    e.currentTarget.classList.add("active");
    switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
});

function switchChat(chatId, title, desc) {
    currentChatId = chatId;
    isInitialMessagesLoad = true;
    document.getElementById("current-chat-name").textContent = title;
    document.getElementById("current-chat-desc").textContent = desc;
    messagesContainer.innerHTML = "";

    if (unsubscribeMessages) {
        unsubscribeMessages();
    }

    const msgsRef = ref(db, `messages/${chatId}`);
    unsubscribeMessages = onValue(msgsRef, (snapshot) => {
        if (currentChatId !== chatId) return;
        const previousCount = messagesContainer.children.length;
        messagesContainer.innerHTML = "";
        let lastMsg = null;

        snapshot.forEach((child) => {
            const msgData = child.val();
            lastMsg = msgData;
            renderMessage(child.key, msgData);
        });

        const newCount = messagesContainer.children.length;
        if (!isInitialMessagesLoad && newCount > previousCount && lastMsg && lastMsg.senderId !== currentUser.uid) {
            playNotificationSound();
        }
        isInitialMessagesLoad = false;
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
}

// عرض الرسائل مع زر الحذف للمرسل والمطور
function renderMessage(msgKey, msg) {
    const isMine = msg.senderId === currentUser.uid;
    const canDelete = isMine || isAdminVerified;
    const div = document.createElement("div");
    div.className = `message-card ${isMine ? "mine" : ""}`;

    let contentHTML = "";
    if (msg.type === "text") {
        contentHTML = `<p>${escapeHTML(msg.text)}</p>`;
    } else if (msg.type === "image") {
        contentHTML = `<img src="${msg.mediaUrl}" alt="صورة">`;
    } else if (msg.type === "video") {
        contentHTML = `<video src="${msg.mediaUrl}" controls></video>`;
    } else if (msg.type === "audio") {
        contentHTML = `<audio src="${msg.mediaUrl}" controls></audio>`;
    }

    div.innerHTML = `
        <div class="msg-header-row">
            <span class="msg-sender">${isMine ? "أنت" : escapeHTML(msg.senderName)}</span>
            ${canDelete ? `<button class="msg-delete-btn" onclick="deleteSingleMessage('${msgKey}')" title="حذف الرسالة"><i class="fas fa-trash"></i></button>` : ""}
        </div>
        ${contentHTML}
    `;
    messagesContainer.appendChild(div);
}

function escapeHTML(str) {
    if (!str) return "";
    return str.replace(/[&<>'"]/g, tag => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[tag]));
}

// حذف رسالة فردية
window.deleteSingleMessage = (msgKey) => {
    if (confirm("هل تريد حذف هذه الرسالة؟")) {
        remove(ref(db, `messages/${currentChatId}/${msgKey}`));
    }
};

// مسح المحادثة بالكامل (متاح للمطور)
document.getElementById("clear-chat-btn").addEventListener("click", () => {
    if (!isAdminVerified) return;
    if (confirm("هل أنت متأكد من مسح جميع رسائل هذه المحادثة نهائياً؟")) {
        remove(ref(db, `messages/${currentChatId}`));
    }
});

// إرسال رسالة نصية
function sendTextMessage() {
    const text = messageInput.value.trim();
    if (!text || !currentUserData) return;

    push(ref(db, `messages/${currentChatId}`), {
        senderId: currentUser.uid,
        senderName: currentUserData.name,
        type: "text",
        text: text,
        timestamp: Date.now()
    });
    messageInput.value = "";
}

document.getElementById("send-btn").addEventListener("click", sendTextMessage);
messageInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendTextMessage();
});

// رفع صور وفيديو وملفات صوتية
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
    const fileRef = storageRef(storage, `chat_media/${currentChatId}/${Date.now()}_${fileBlob.name || 'voice.webm'}`);
    await uploadBytes(fileRef, fileBlob);
    const url = await getDownloadURL(fileRef);

    push(ref(db, `messages/${currentChatId}`), {
        senderId: currentUser.uid,
        senderName: currentUserData.name,
        type: type,
        mediaUrl: url,
        timestamp: Date.now()
    });
}

// تسجيل الرسائل الصوتية
let mediaRecorder;
let audioChunks = [];
const recordBtn = document.getElementById("record-btn");

recordBtn.addEventListener("click", async () => {
    if (!mediaRecorder || mediaRecorder.state === "inactive") {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];

            mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
            mediaRecorder.onstop = async () => {
                const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
                await uploadMediaAndSend(audioBlob, "audio");
                stream.getTracks().forEach(track => track.stop());
            };

            mediaRecorder.start();
            recordBtn.classList.add("recording");
        } catch (err) {
            alert("يرجى السماح بالوصول للميكروفون لتسجيل رسالة صوتية.");
        }
    } else {
        mediaRecorder.stop();
        recordBtn.classList.remove("recording");
    }
});

// ==========================================
// تعديل الملف الشخصي (الاسم والصورة)
// ==========================================
const profileModal = document.getElementById("profile-modal");
const editNameInput = document.getElementById("edit-name-input");
const editAvatarPreview = document.getElementById("edit-avatar-preview");
const editAvatarInput = document.getElementById("edit-avatar-input");
let selectedAvatarFile = null;

document.getElementById("profile-open-btn").addEventListener("click", () => {
    if (!currentUserData) return;
    editNameInput.value = currentUserData.name;
    editAvatarPreview.src = currentUserData.photo;
    selectedAvatarFile = null;
    profileModal.classList.remove("hidden");
});

document.getElementById("close-profile-btn").addEventListener("click", () => {
    profileModal.classList.add("hidden");
});

editAvatarInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
        selectedAvatarFile = file;
        editAvatarPreview.src = URL.createObjectURL(file);
    }
});

document.getElementById("save-profile-btn").addEventListener("click", async () => {
    const newName = editNameInput.value.trim();
    if (!newName) return alert("يرجى إدخال اسم صحيح.");

    const saveBtn = document.getElementById("save-profile-btn");
    saveBtn.disabled = true;
    saveBtn.textContent = "جاري الحفظ...";

    try {
        let photoUrl = currentUserData.photo;
        if (selectedAvatarFile) {
            const avatarRef = storageRef(storage, `avatars/${currentUser.uid}_${Date.now()}`);
            await uploadBytes(avatarRef, selectedAvatarFile);
            photoUrl = await getDownloadURL(avatarRef);
        }

        await update(ref(db, `users/${currentUser.uid}`), {
            name: newName,
            photo: photoUrl
        });

        await updateProfile(currentUser, {
            displayName: newName,
            photoURL: photoUrl
        });

        profileModal.classList.add("hidden");
    } catch (err) {
        alert("حدث خطأ أثناء تحديث الملف الشخصي: " + err.message);
    } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i class="fas fa-save"></i> حفظ التغييرات';
    }
});

// ==========================================
// لوحة تحكم المطور (Admin Panel)
// ==========================================
const adminModal = document.getElementById("admin-modal");
document.getElementById("admin-open-btn").addEventListener("click", () => adminModal.classList.remove("hidden"));
document.getElementById("close-admin-btn").addEventListener("click", () => adminModal.classList.add("hidden"));

document.getElementById("admin-verify-btn").addEventListener("click", () => {
    const pass = document.getElementById("admin-pass-input").value;
    if (pass === "zenfar135792468") {
        isAdminVerified = true;
        document.getElementById("admin-login-section").classList.add("hidden");
        document.getElementById("admin-dashboard-section").classList.remove("hidden");
        document.getElementById("clear-chat-btn").classList.remove("hidden");
        // إعادة تحميل الرسائل لإظهار أزرار الحذف للمطور
        switchChat(currentChatId, document.getElementById("current-chat-name").textContent, document.getElementById("current-chat-desc").textContent);
    } else {
        alert("كلمة المرور غير صحيحة!");
    }
});

window.toggleBan = (uid, status) => {
    update(ref(db, `users/${uid}`), { banned: status });
};

window.deleteUserAccount = (uid) => {
    if (confirm("هل أنت متأكد من حذف بيانات هذا الحساب نهائياً؟")) {
        remove(ref(db, `users/${uid}`));
    }
};
