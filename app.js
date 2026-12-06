import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, push, onValue, update, remove, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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
provider.setCustomParameters({ prompt: "select_account" });

let currentUser = null;
let currentUserData = null;
let currentChatId = "global_group";
let isAdminVerified = false;
let officialAdminUid = null;
let soundEnabled = true;
let isInitialLoad = true;
let unsubscribeMessages = null;
let selectedAvatarDataUrl = null;

// صوت الإشعارات
function playNotificationSound() {
    if (!soundEnabled) return;
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(750, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.14);
    } catch (e) {}
}

// تحويل الملف إلى DataURL أو ضغط الصور للعمل مباشرة على قاعدة البيانات
function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
    });
}

function compressImageToDataURL(file, maxWidth = 650, quality = 0.72) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                let w = img.width;
                let h = img.height;
                if (w > maxWidth) {
                    h = Math.round((h * maxWidth) / w);
                    w = maxWidth;
                }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL("image/jpeg", quality));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// عرض أخطاء الدخول
function showAuthError(error) {
    const errorBox = document.getElementById("auth-error-box");
    errorBox.classList.remove("hidden");
    let msg = `خطأ في تسجيل الدخول (${error.code || ""}): ${error.message}`;
    if (error.code === "auth/unauthorized-domain") {
        msg = `النطاق (${window.location.hostname}) غير مضاف في Firebase.<br>اذهب إلى Firebase Console > Authentication > Settings > Authorized domains وأضف: <b>${window.location.hostname}</b>`;
    } else if (error.code === "auth/operation-not-allowed") {
        msg = "تسجيل الدخول عبر Google غير مفعّل في مشروع Firebase الجديد.";
    }
    errorBox.innerHTML = msg;
}

getRedirectResult(auth).catch((err) => {
    if (err) showAuthError(err);
});

// تسجيل الدخول بجوجل
document.getElementById("google-login-btn").addEventListener("click", async () => {
    document.getElementById("auth-error-box").classList.add("hidden");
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
function handleLogout() {
    isAdminVerified = false;
    signOut(auth);
}
document.getElementById("logout-btn").addEventListener("click", handleLogout);
document.getElementById("banned-logout-btn").addEventListener("click", handleLogout);

// تحديث ظهور أيقونة المطور
function updateAdminButtonVisibility() {
    const adminBtn = document.getElementById("admin-open-btn");
    if (!currentUser || !adminBtn) return;

    if (!officialAdminUid) {
        adminBtn.classList.remove("hidden");
    } else if (officialAdminUid === currentUser.uid) {
        adminBtn.classList.remove("hidden");
        isAdminVerified = true;
    } else {
        adminBtn.classList.add("hidden");
        isAdminVerified = false;
    }
}

// مراقبة حالة المستخدم
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        const userRef = ref(db, `users/${user.uid}`);
        const snapshot = await get(userRef);

        if (!snapshot.exists()) {
            await set(userRef, {
                uid: user.uid,
                name: user.displayName || "عضو جديد",
                email: user.email || "",
                photo: user.photoURL || "https://via.placeholder.com/45",
                banned: false,
                joinedGroup: true,
                lastSeen: Date.now()
            });
        }

        onValue(ref(db, "settings/officialAdminUid"), (adminSnap) => {
            officialAdminUid = adminSnap.val();
            updateAdminButtonVisibility();
            if (currentChatId) {
                switchChat(currentChatId, document.getElementById("current-chat-name").textContent, document.getElementById("current-chat-desc").textContent);
            }
        });

        onValue(userRef, (snap) => {
            const data = snap.val();
            if (!data) {
                signOut(auth);
                return;
            }
            currentUserData = data;
            if (data.banned) {
                document.getElementById("auth-screen").classList.add("hidden");
                document.getElementById("app-screen").classList.add("hidden");
                document.getElementById("banned-screen").classList.remove("hidden");
            } else {
                document.getElementById("banned-screen").classList.add("hidden");
                document.getElementById("auth-screen").classList.add("hidden");
                document.getElementById("app-screen").classList.remove("hidden");
                document.getElementById("my-avatar").src = data.photo || "https://via.placeholder.com/45";
                document.getElementById("my-name").textContent = data.name;
            }
        });

        loadUsersList();
        switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
    } else {
        currentUser = null;
        currentUserData = null;
        document.getElementById("app-screen").classList.add("hidden");
        document.getElementById("banned-screen").classList.add("hidden");
        document.getElementById("auth-screen").classList.remove("hidden");
    }
});

// كتم وتفعيل الصوت
document.getElementById("sound-toggle-btn").addEventListener("click", (e) => {
    soundEnabled = !soundEnabled;
    e.currentTarget.innerHTML = soundEnabled ? '<i class="fas fa-volume-up"></i>' : '<i class="fas fa-volume-mute"></i>';
});

// تعديل الملف الشخصي (بدون Storage - حفظ مباشر للصورة)
const profileModal = document.getElementById("profile-modal");
document.getElementById("profile-open-btn").addEventListener("click", () => {
    selectedAvatarDataUrl = null;
    document.getElementById("edit-name-input").value = currentUserData?.name || "";
    document.getElementById("edit-avatar-preview").src = currentUserData?.photo || "https://via.placeholder.com/80";
    profileModal.classList.remove("hidden");
});

document.getElementById("close-profile-btn").addEventListener("click", () => {
    profileModal.classList.add("hidden");
});

document.getElementById("change-avatar-btn").addEventListener("click", () => {
    document.getElementById("edit-avatar-input").click();
});

document.getElementById("edit-avatar-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
        selectedAvatarDataUrl = await compressImageToDataURL(file, 250, 0.75);
        document.getElementById("edit-avatar-preview").src = selectedAvatarDataUrl;
    } catch (err) {
        alert("تعذر قراءة الصورة المختارة.");
    }
});

document.getElementById("save-profile-btn").addEventListener("click", async () => {
    const newName = document.getElementById("edit-name-input").value.trim();
    if (!newName) return alert("يرجى إدخال الاسم");

    const saveBtn = document.getElementById("save-profile-btn");
    saveBtn.disabled = true;
    saveBtn.textContent = "جاري الحفظ...";

    try {
        const photoUrl = selectedAvatarDataUrl || currentUserData.photo;
        await update(ref(db, `users/${currentUser.uid}`), {
            name: newName,
            photo: photoUrl
        });
        profileModal.classList.add("hidden");
    } catch (err) {
        alert("خطأ أثناء حفظ البيانات: " + err.message);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "حفظ التغييرات";
    }
});

// تحميل قائمة المستخدمين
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

            if (u.uid !== currentUser.uid && !u.banned) {
                const card = document.createElement("div");
                card.className = "chat-card";
                card.innerHTML = `
                    <img src="${u.photo || 'https://via.placeholder.com/38'}" alt="">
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

            const adminRow = document.createElement("div");
            adminRow.className = "admin-user-row";
            adminRow.innerHTML = `
                <div>
                    <strong>${u.name}</strong> ${u.uid === officialAdminUid ? '<span style="color:#c77dff;">(المطور)</span>' : ''}<br>
                    <small style="color:#b892ff">${u.email}</small>
                </div>
                <div>
                    ${u.uid !== currentUser.uid ? (
                        u.banned 
                        ? `<button type="button" class="unban-btn" data-uid="${u.uid}" data-action="unban">رفع الحظر</button>`
                        : `<button type="button" class="ban-btn" data-uid="${u.uid}" data-action="ban">حظر</button>`
                    ) : ''}
                    ${u.uid !== currentUser.uid ? `<button type="button" class="del-btn" data-uid="${u.uid}" data-action="delete">حذف</button>` : ''}
                </div>
            `;
            adminUsersContainer.appendChild(adminRow);
        });

        adminUsersContainer.querySelectorAll("button").forEach(btn => {
            btn.addEventListener("click", () => {
                const uid = btn.getAttribute("data-uid");
                const action = btn.getAttribute("data-action");
                if (action === "ban") update(ref(db, `users/${uid}`), { banned: true });
                else if (action === "unban") update(ref(db, `users/${uid}`), { banned: false });
                else if (action === "delete" && confirm("حذف هذا الحساب نهائياً؟")) remove(ref(db, `users/${uid}`));
            });
        });

        document.getElementById("total-users-count").textContent = count;
    });
}

// التبديل للجروب العام
document.getElementById("btn-global-chat").addEventListener("click", (e) => {
    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
    e.currentTarget.classList.add("active");
    switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
});

function switchChat(chatId, title, desc) {
    currentChatId = chatId;
    isInitialLoad = true;
    document.getElementById("current-chat-name").textContent = title;
    document.getElementById("current-chat-desc").textContent = desc;
    const messagesContainer = document.getElementById("messages-container");
    messagesContainer.innerHTML = "";

    if (unsubscribeMessages) {
        unsubscribeMessages();
    }

    const msgsRef = ref(db, `messages/${chatId}`);
    unsubscribeMessages = onValue(msgsRef, (snapshot) => {
        if (currentChatId !== chatId) return;
        messagesContainer.innerHTML = "";
        let lastMsg = null;

        snapshot.forEach((child) => {
            const msg = child.val();
            lastMsg = msg;
            renderMessage(child.key, msg);
        });

        if (!isInitialLoad && lastMsg && lastMsg.senderId !== currentUser.uid) {
            playNotificationSound();
        }
        isInitialLoad = false;
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
}

function renderMessage(msgKey, msg) {
    const messagesContainer = document.getElementById("messages-container");
    const isMine = msg.senderId === currentUser.uid;
    const canDelete = isMine || isAdminVerified || (officialAdminUid && officialAdminUid === currentUser.uid);

    const div = document.createElement("div");
    div.className = `message-card ${isMine ? "mine" : ""}`;

    let contentHTML = "";
    if (msg.type === "text") contentHTML = `<p>${msg.text}</p>`;
    else if (msg.type === "image") contentHTML = `<img src="${msg.mediaUrl}" alt="صورة">`;
    else if (msg.type === "video") contentHTML = `<video src="${msg.mediaUrl}" controls></video>`;
    else if (msg.type === "audio") contentHTML = `<audio src="${msg.mediaUrl}" controls></audio>`;

    div.innerHTML = `
        <div class="msg-header">
            <span class="msg-sender">${isMine ? "أنت" : msg.senderName}</span>
            ${canDelete ? `<button type="button" class="msg-del-btn" title="حذف الرسالة"><i class="fas fa-trash"></i></button>` : ""}
        </div>
        ${contentHTML}
    `;

    if (canDelete) {
        const delBtn = div.querySelector(".msg-del-btn");
        if (delBtn) {
            delBtn.addEventListener("click", () => {
                remove(ref(db, `messages/${currentChatId}/${msgKey}`));
            });
        }
    }

    messagesContainer.appendChild(div);
}

// إرسال رسالة نصية
function sendTextMessage() {
    const messageInput = document.getElementById("message-input");
    const text = messageInput.value.trim();
    if (!text) return;

    push(ref(db, `messages/${currentChatId}`), {
        senderId: currentUser.uid,
        senderName: currentUserData?.name || currentUser.displayName,
        type: "text",
        text: text,
        timestamp: Date.now()
    });
    messageInput.value = "";
}

document.getElementById("send-btn").addEventListener("click", sendTextMessage);
document.getElementById("message-input").addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendTextMessage();
});

// إرسال الوسائط مباشرة عبر قاعدة البيانات بدون الاتصال بـ Firebase Storage
const fileInput = document.getElementById("file-input");
document.getElementById("attach-btn").addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    let type = "image";
    if (file.type.startsWith("video/")) type = "video";
    else if (file.type.startsWith("audio/")) type = "audio";

    await sendMediaDirectlyToDB(file, type);
    fileInput.value = "";
});

async function sendMediaDirectlyToDB(fileBlob, type) {
    const attachBtn = document.getElementById("attach-btn");
    attachBtn.disabled = true;

    try {
        let mediaUrl = "";
        if (type === "image") {
            mediaUrl = await compressImageToDataURL(fileBlob, 700, 0.72);
        } else {
            // حد أقصى 4 ميجابايت للفيديو والصوتيات لضمان سرعة قاعدة البيانات
            if (fileBlob.size > 4 * 1024 * 1024) {
                alert("حجم الملف كبير جداً. الحد الأقصى للملفات الصوتية والفيديو هو 4 ميجابايت.");
                return;
            }
            mediaUrl = await readFileAsDataURL(fileBlob);
        }

        await push(ref(db, `messages/${currentChatId}`), {
            senderId: currentUser.uid,
            senderName: currentUserData?.name || currentUser.displayName,
            type: type,
            mediaUrl: mediaUrl,
            timestamp: Date.now()
        });
    } catch (err) {
        alert("تعذر إرسال الملف: " + err.message);
    } finally {
        attachBtn.disabled = false;
    }
}

// تسجيل الرسائل الصوتية مباشرة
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
                await sendMediaDirectlyToDB(audioBlob, "audio");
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

// لوحة تحكم المطور
const adminModal = document.getElementById("admin-modal");

document.getElementById("admin-open-btn").addEventListener("click", () => {
    if (officialAdminUid && officialAdminUid !== currentUser.uid) {
        alert("هذه اللوحة مخصصة للمطور الرسمي فقط.");
        return;
    }
    adminModal.classList.remove("hidden");
    if (isAdminVerified || officialAdminUid === currentUser.uid) {
        document.getElementById("admin-login-section").classList.add("hidden");
        document.getElementById("admin-dashboard-section").classList.remove("hidden");
    }
});

document.getElementById("close-admin-btn").addEventListener("click", () => {
    adminModal.classList.add("hidden");
});

document.getElementById("admin-verify-btn").addEventListener("click", async () => {
    const pass = document.getElementById("admin-pass-input").value;
    if (pass === "zenfar135792468") {
        if (!officialAdminUid) {
            await set(ref(db, "settings/officialAdminUid"), currentUser.uid);
            officialAdminUid = currentUser.uid;
        }
        if (officialAdminUid === currentUser.uid) {
            isAdminVerified = true;
            document.getElementById("admin-login-section").classList.add("hidden");
            document.getElementById("admin-dashboard-section").classList.remove("hidden");
            updateAdminButtonVisibility();
            switchChat(currentChatId, document.getElementById("current-chat-name").textContent, document.getElementById("current-chat-desc").textContent);
        } else {
            alert("تم تسجيل حساب مطور رسمي مسبقاً.");
        }
    } else {
        alert("كلمة المرور غير صحيحة!");
    }
});

document.getElementById("clear-current-chat-btn").addEventListener("click", () => {
    if (confirm("هل أنت متأكد من مسح جميع الرسائل في هذه المحادثة؟")) {
        remove(ref(db, `messages/${currentChatId}`));
    }
});
