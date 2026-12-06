// حالة التطبيق الافتراضية
const state = {
    currentUser: {
        id: 'dev-1',
        name: 'المطور الرئيسي',
        isAdmin: true,
        isBanned: false,
        avatar: document.getElementById('current-user-avatar').src
    },
    users: [
        { id: 'u-101', name: 'أحمد علي', isBanned: false },
        { id: 'u-102', name: 'سارة محمود', isBanned: true },
        { id: 'u-103', name: 'خالد حسن', isBanned: false }
    ],
    attachedMedia: null, // { type: 'image' | 'audio', url: string, name: string }
    mediaRecorder: null,
    audioChunks: [],
    isRecording: false
};

// عناصر الواجهة
const chatMessages = document.getElementById('chat-messages');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const fileInput = document.getElementById('file-input');

// 1. تعديل الملف الشخصي
const editProfileBtn = document.getElementById('edit-profile-btn');
const profileModal = document.getElementById('profile-modal');
const editNameInput = document.getElementById('edit-name-input');
const editAvatarInput = document.getElementById('edit-avatar-input');
const saveProfileBtn = document.getElementById('save-profile-btn');
const closeProfileBtn = document.getElementById('close-profile-btn');

editProfileBtn.addEventListener('click', () => {
    editNameInput.value = state.currentUser.name;
    profileModal.classList.remove('hidden');
});

closeProfileBtn.addEventListener('click', () => {
    profileModal.classList.add('hidden');
});

saveProfileBtn.addEventListener('click', () => {
    const newName = editNameInput.value.trim();
    if (newName) {
        state.currentUser.name = newName;
        document.getElementById('current-user-name').textContent = newName;
    }
    if (editAvatarInput.files && editAvatarInput.files[0]) {
        const reader = new FileReader();
        reader.onload = (e) => {
            state.currentUser.avatar = e.target.result;
            document.getElementById('current-user-avatar').src = e.target.result;
        };
        reader.readAsDataURL(editAvatarInput.files[0]);
    }
    profileModal.classList.add('hidden');
});

// 2. تسجيل الصوت
const recordAudioBtn = document.getElementById('record-audio-btn');

recordAudioBtn.addEventListener('click', async () => {
    if (!state.isRecording) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            state.mediaRecorder = new MediaRecorder(stream);
            state.audioChunks = [];

            state.mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) state.audioChunks.push(e.data);
            };

            state.mediaRecorder.onstop = () => {
                const audioBlob = new Blob(state.audioChunks, { type: 'audio/webm' });
                const audioUrl = URL.createObjectURL(audioBlob);
                showMediaPreview('audio', audioUrl, 'تسجيل صوتي.webm');
                stream.getTracks().forEach(track => track.stop());
            };

            state.mediaRecorder.start();
            state.isRecording = true;
            recordAudioBtn.classList.add('recording');
            recordAudioBtn.textContent = '⏹️';
        } catch (err) {
            alert('تعذر الوصول إلى الميكروفون. يرجى منح الصلاحية من المتصفح.');
        }
    } else {
        state.mediaRecorder.stop();
        state.isRecording = false;
        recordAudioBtn.classList.remove('recording');
        recordAudioBtn.textContent = '🎤';
    }
});

// 5. معاينة الوسائط فوق حقل الإدخال
const mediaPreviewContainer = document.getElementById('media-preview-container');
const previewImage = document.getElementById('preview-image');
const previewAudio = document.getElementById('preview-audio');
const previewFilename = document.getElementById('preview-filename');
const cancelMediaBtn = document.getElementById('cancel-media-btn');
const viewOnceCheckbox = document.getElementById('view-once-checkbox');

fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        showMediaPreview('image', ev.target.result, file.name);
    };
    reader.readAsDataURL(file);
});

function showMediaPreview(type, url, name) {
    state.attachedMedia = { type, url, name };
    mediaPreviewContainer.classList.remove('hidden');
    previewFilename.textContent = name;

    if (type === 'image') {
        previewImage.src = url;
        previewImage.classList.remove('hidden');
        previewAudio.classList.add('hidden');
        viewOnceCheckbox.parentElement.classList.remove('hidden');
    } else if (type === 'audio') {
        previewAudio.src = url;
        previewAudio.classList.remove('hidden');
        previewImage.classList.add('hidden');
        viewOnceCheckbox.checked = false;
        viewOnceCheckbox.parentElement.classList.add('hidden');
    }
}

function clearMediaPreview() {
    state.attachedMedia = null;
    fileInput.value = '';
    previewImage.src = '';
    previewAudio.src = '';
    viewOnceCheckbox.checked = false;
    mediaPreviewContainer.classList.add('hidden');
}

cancelMediaBtn.addEventListener('click', clearMediaPreview);

// إرسال الرسائل
sendBtn.addEventListener('click', sendMessage);
messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendMessage();
});

function sendMessage() {
    if (state.currentUser.isBanned) {
        alert('حسابك محظور من إرسال الرسائل.');
        return;
    }

    const text = messageInput.value.trim();
    if (!text && !state.attachedMedia) return;

    const msgDiv = document.createElement('div');
    msgDiv.className = 'message';

    const senderTag = document.createElement('strong');
    senderTag.style.display = 'block';
    senderTag.style.fontSize = '12px';
    senderTag.style.color = '#008069';
    senderTag.textContent = state.currentUser.name;
    msgDiv.appendChild(senderTag);

    if (state.attachedMedia) {
        if (state.attachedMedia.type === 'image') {
            if (viewOnceCheckbox.checked) {
                // 3. زر فتح الصورة لمرة واحدة
                const imgDataUrl = state.attachedMedia.url;
                const openOnceBtn = document.createElement('button');
                openOnceBtn.className = 'view-once-btn';
                openOnceBtn.textContent = '📷 صورة للعرض مرة واحدة (اضغط للفتح)';
                openOnceBtn.onclick = function() {
                    openProtectedViewOnce(imgDataUrl, openOnceBtn);
                };
                msgDiv.appendChild(openOnceBtn);
            } else {
                const img = document.createElement('img');
                img.src = state.attachedMedia.url;
                img.style.maxWidth = '100%';
                img.style.borderRadius = '8px';
                img.style.marginTop = '5px';
                msgDiv.appendChild(img);
            }
        } else if (state.attachedMedia.type === 'audio') {
            const audio = document.createElement('audio');
            audio.controls = true;
            audio.src = state.attachedMedia.url;
            audio.style.marginTop = '5px';
            msgDiv.appendChild(audio);
        }
    }

    if (text) {
        const p = document.createElement('p');
        p.textContent = text;
        p.style.marginTop = '4px';
        msgDiv.appendChild(p);
    }

    chatMessages.appendChild(msgDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    messageInput.value = '';
    clearMediaPreview();
}

// 3. حماية صور العرض لمرة واحدة على الهاتف (رسمها داخل Canvas ومنع اللمس المطول)
const viewOnceModal = document.getElementById('view-once-modal');
const protectedCanvas = document.getElementById('protected-canvas');
const closeViewOnceBtn = document.getElementById('close-view-once-btn');
let activeViewOnceBtn = null;

function openProtectedViewOnce(dataUrl, triggerBtn) {
    activeViewOnceBtn = triggerBtn;
    const ctx = protectedCanvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
        protectedCanvas.width = img.width;
        protectedCanvas.height = img.height;
        ctx.clearRect(0, 0, protectedCanvas.width, protectedCanvas.height);
        ctx.drawImage(img, 0, 0);
        viewOnceModal.classList.remove('hidden');
    };
    img.src = dataUrl;
}

closeViewOnceBtn.addEventListener('click', () => {
    const ctx = protectedCanvas.getContext('2d');
    ctx.clearRect(0, 0, protectedCanvas.width, protectedCanvas.height);
    viewOnceModal.classList.add('hidden');
    if (activeViewOnceBtn) {
        activeViewOnceBtn.disabled = true;
        activeViewOnceBtn.textContent = '🚫 تم فتح الصورة وانتهت صلاحيتها';
        activeViewOnceBtn.onclick = null;
        activeViewOnceBtn = null;
    }
});

// 4. صلاحيات المطور (حظر / إلغاء حظر / حذف الحسابات)
const adminPanelBtn = document.getElementById('admin-panel-btn');
const adminModal = document.getElementById('admin-modal');
const closeAdminBtn = document.getElementById('close-admin-btn');
const usersList = document.getElementById('users-list');

if (!state.currentUser.isAdmin) {
    adminPanelBtn.classList.add('hidden');
}

adminPanelBtn.addEventListener('click', () => {
    renderUsersList();
    adminModal.classList.remove('hidden');
});

closeAdminBtn.addEventListener('click', () => {
    adminModal.classList.add('hidden');
});

function renderUsersList() {
    usersList.innerHTML = '';
    state.users.forEach((user, index) => {
        const li = document.createElement('li');
        li.className = 'user-item';
        li.innerHTML = `
            <span>${user.name} ${user.isBanned ? '(محظور 🚫)' : '(نشط ✅)'}</span>
            <div class="user-actions">
                ${user.isBanned 
                    ? `<button class="unban-btn" onclick="toggleBan(${index})">إلغاء الحظر</button>`
                    : `<button class="ban-btn" onclick="toggleBan(${index})">حظر</button>`
                }
                <button class="del-btn" onclick="deleteUser(${index})">حذف</button>
            </div>
        `;
        usersList.appendChild(li);
    });
}

window.toggleBan = function(index) {
    state.users[index].isBanned = !state.users[index].isBanned;
    renderUsersList();
};

window.deleteUser = function(index) {
    const removed = state.users.splice(index, 1)[0];
    renderUsersList();
    const sysMsg = document.createElement('div');
    sysMsg.className = 'message system';
    sysMsg.textContent = `قام المطور بحذف حساب: ${removed.name}`;
    chatMessages.appendChild(sysMsg);
};
