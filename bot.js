const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const BOT_TOKEN = '8149082467:AAFxC2Corjb9glbW8f37izuOQ9VP0dcjrGg';
const ADMIN_PASSWORD = 'Aug212024';
const LIFETIME_THRESHOLD = 50 * 365 * 24 * 60 * 60 * 1000;

const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBNDFi-i58PXRAu0w57armj_Dpn42X6i5g",
    authDomain: "admin-panel-17295.firebaseapp.com",
    databaseURL: "https://admin-panel-17295-default-rtdb.firebaseio.com",
    projectId: "admin-panel-17295",
    storageBucket: "admin-panel-17295.firebasestorage.app",
    messagingSenderId: "185281989467",
    appId: "1:185281989467:web:e47fb327d0c4223483287e",
    measurementId: "G-63JZ6YDWXQ"
};

// Admin IDs
const ADMIN_IDS = [];
const HOST_CHAT_ID = 463357179;
const HOST_KEY_TYPE = 'premium';

// Key Types
const KEY_TYPES = {
    'premium': 'Premium',
    'free': 'Free'
};

const VALIDITY_PERIODS = {
    '5': '5 Minutes',
    '10': '10 Minutes',
    '30': '30 Minutes',
    '60': '60 Minutes',
    '180': '180 Minutes (3 Hours)',
    '1440': '1 Day',
    '4320': '3 Days',
    '10080': '1 Week',
    '21600': '15 Days',
    '43200': '1 Month',
    '129600': '3 Months',
    '525600': '1 Year',
    '0': 'Lifetime'
};

const KEYS_PER_PAGE = 10;

const bot = new TelegramBot(BOT_TOKEN, {
    polling: {
        interval: 1000,
        autoStart: true,
        params: {
            timeout: 10
        }
    }
});

class FirebaseManager {
    constructor() {
        this.baseURL = FIREBASE_CONFIG.databaseURL;
        this.apiKey = FIREBASE_CONFIG.apiKey;
    }

    async getAllKeys() {
        try {
            const response = await axios.get(`${this.baseURL}/users.json?auth=${this.apiKey}`, {
                timeout: 10000
            });
            return response.data || {};
        } catch (error) {
            console.error('Error getting all keys:', error.message);
            throw new Error("Database error. Please try again later.");
        }
    }

    async getKey(keyName, retries = 3) {
        for (let i = 0; i < retries; i++) {
            try {
                const response = await axios.get(`${this.baseURL}/users/${keyName}.json?auth=${this.apiKey}`, {
                    timeout: 10000
                });
                if (response.data === null) {
                    return null;
                }
                return response.data;
            } catch (error) {
                if (error.response && error.response.status === 404) {
                    return null;
                }
                if (i === retries - 1) {
                    console.error(`Error getting key ${keyName} after ${retries} retries:`, error.message);
                    throw new Error("Database error. Please try again later.");
                }
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }
    }

    async createKey(keyName, keyData) {
        try {
            await axios.put(`${this.baseURL}/users/${keyName}.json?auth=${this.apiKey}`, keyData, {
                timeout: 10000
            });
            return true;
        } catch (error) {
            console.error(`Error creating key ${keyName}:`, error.message);
            return false;
        }
    }

    async updateKey(keyName, updates) {
        try {
            await axios.patch(`${this.baseURL}/users/${keyName}.json?auth=${this.apiKey}`, updates, {
                timeout: 10000
            });
            return true;
        } catch (error) {
            console.error(`Error updating key ${keyName}:`, error.message);
            return false;
        }
    }

    async deleteKey(keyName) {
        try {
            for (const [userId, state] of Object.entries(userStates)) {
                if (state.state === 'awaiting_activation_key' && state.key === keyName) {
                    throw new Error(`Key ${keyName} is being activated by user ${userId}`);
                }
            }
            await axios.delete(`${this.baseURL}/users/${keyName}.json?auth=${this.apiKey}`, {
                timeout: 10000
            });
            return true;
        } catch (error) {
            console.error(`Error deleting key ${keyName}:`, error.message);
            return false;
        }
    }
}

const firebaseManager = new FirebaseManager();
const userStates = {};

async function assignKeyToHost() {
    try {
        const now = Date.now();
        const allKeys = await firebaseManager.getAllKeys();
        
        let hostHasActiveKey = false;
        let currentHostKey = null;
        
        for (const [key, data] of Object.entries(allKeys)) {
            if (data.chatId === HOST_CHAT_ID) {
                currentHostKey = key;
                if (data.isLifetime || (data.expiresAt && data.expiresAt > now + 3 * 60 * 1000)) {
                    hostHasActiveKey = true;
                    break;
                }
            }
        }

        if (hostHasActiveKey) {
            console.log(`Host ${HOST_CHAT_ID} already has an active key: ${currentHostKey}`);
            return;
        }

        let availableKey = null;
        for (const [key, data] of Object.entries(allKeys)) {
            if (data.keyType === HOST_KEY_TYPE && 
                !data.chatId && 
                (data.isLifetime || (data.expiresAt && data.expiresAt > now))) {
                availableKey = key;
                break;
            }
        }

        if (!availableKey) {
            console.log(`No available key of type ${HOST_KEY_TYPE} for host ${HOST_CHAT_ID}`);
            return;
        }

        const updates = {
            chatId: HOST_CHAT_ID,
            activatedAt: now
        };

        if (await firebaseManager.updateKey(availableKey, updates)) {
            console.log(`Assigned key ${availableKey} to host ${HOST_CHAT_ID}`);
            
            if (currentHostKey) {
                console.log(`Replaced expiring key ${currentHostKey} with new key ${availableKey} for host ${HOST_CHAT_ID}`);
            }
        } else {
            console.error(`Failed to assign key ${availableKey} to host ${HOST_CHAT_ID}`);
        }
    } catch (error) {
        console.error('Error in assignKeyToHost:', error);
    }
}

console.log('Starting host auto-activation background worker...');
assignKeyToHost();
setInterval(assignKeyToHost, 5 * 60 * 1000);

function isAdmin(userId) {
    return ADMIN_IDS.includes(userId);
}

function generateRandomKey(length = 12) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function formatExpiration(expiresAt, isLifetime, validityMinutes = null, isAssigned = false) {
    if (isLifetime) {
        return isAssigned ? "Lifetime" : "Lifetime (Not Started)";
    }
    
    const now = Date.now();
    
    if (!isAssigned && validityMinutes !== null) {
        return `${formatValidityMinutes(validityMinutes)} (Not Started)`;
    }
    
    if (!expiresAt) {
        return "Not Started";
    }
    
    const diff = expiresAt - now;
    
    if (diff <= 0) {
        return "Expired";
    }
    
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    
    let result = '';
    if (days > 0) {
        result += `${days}d `;
    }
    if (hours > 0 || days > 0) {
        result += `${hours}h `;
    }
    result += `${minutes}m`;
    
    return result;
}

function formatValidityMinutes(minutes) {
    if (minutes === 0) return "Lifetime";
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const mins = minutes % 60;
    let result = [];
    if (days > 0) result.push(`${days}d`);
    if (hours > 0) result.push(`${hours}h`);
    if (mins > 0) result.push(`${mins}m`);
    return result.join(' ');
}

function getMainMenuKeyboard(userId) {
    const keyboard = [
        ['👮‍♂️ Admin Panel']
    ];
    
    return {
        resize_keyboard: true,
        keyboard: keyboard
    };
}

function getAdminPanelKeyboard() {
    return {
        resize_keyboard: true,
        keyboard: [
            ['🔑 Create Key', '📋 List Keys'],
            ['📊 Statistics', '🗑️ Delete Key'],
            ['🔄 Move Key', '♻️ Reactivate Key'],
            ['✏️ Edit Key', '🔍 Debug Key'],
            ['🗑️ Remove Expired', '🗑️ Remove Active'],
            ['🚪 Logout', '🏠 Main Menu']
        ]
    };
}

// Bot commands
bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    const user = msg.from;
    
    bot.sendMessage(chatId, 
        `👋 Hello ${user.first_name}!\n\n` +
        "Welcome to License Key Manager Bot.\n\n" +
        "Please select an option:",
        {
            reply_markup: getMainMenuKeyboard(user.id)
        }
    );
});

bot.onText(/\/help/, (msg) => {
    const chatId = msg.chat.id;
    
    bot.sendMessage(chatId, 
        "🔑 *License Key Manager Bot Help*\n\n" +
        "*User Commands:*\n" +
        "/start - Start the bot\n" +
        "/activate <key> - Activate a license key\n" +
        "/help - Show this help message\n\n" +
        "*Admin Commands:*\n" +
        "/admin - Admin login\n" +
        "/createkey - Create a new license key\n" +
        "/listkeys - List all keys\n" +
        "/stats - Show key statistics\n" +
        "/deletekey - Delete a key\n" +
        "/movekey - Move a key between types\n" +
        "/reactivate - Reactivate a key\n" +
        "/editkey - Edit a key\n" +
        "/removeexpired - Remove all expired keys\n" +
        "/removeactive - Remove all active keys\n" +
        "/debugkey <key> - Debug a specific key\n" +
        "/logout - Admin logout",
        { 
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: [['🏠 Main Menu']],
                resize_keyboard: true
            }
        }
    );
});

bot.onText(/\/admin/, (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    
    if (isAdmin(userId)) {
        bot.sendMessage(chatId, "✅ You are already logged in as admin.", {
            reply_markup: getAdminPanelKeyboard()
        });
        return;
    }
    
    userStates[userId] = { state: 'awaiting_password' };
    bot.sendMessage(chatId, "🔐 Please enter the admin password:", {
        reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
    });
});

bot.onText(/\/logout/, (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    
    if (isAdmin(userId)) {
        const index = ADMIN_IDS.indexOf(userId);
        if (index > -1) {
            ADMIN_IDS.splice(index, 1);
        }
        bot.sendMessage(chatId, "✅ You have been logged out as admin.", {
            reply_markup: getMainMenuKeyboard(userId)
        });
    } else {
        bot.sendMessage(chatId, "⛔ You are not logged in as admin.", {
            reply_markup: getMainMenuKeyboard(userId)
        });
    }
});

bot.onText(/\/debugkey (.+)/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    if (!isAdmin(userId)) {
        bot.sendMessage(chatId, "⛔ You are not authorized!", {
            reply_markup: getMainMenuKeyboard(userId)
        });
        return;
    }
    const key = match[1].trim().toUpperCase();
    try {
        const keyData = await firebaseManager.getKey(key);
        if (!keyData) {
            bot.sendMessage(chatId, `⚠️ Key \`${key}\` not found in the database.`, {
                parse_mode: 'Markdown',
                reply_markup: { keyboard: [['🏠 Main Menu']], resize_keyboard: true }
            });
            return;
        }
        bot.sendMessage(chatId, 
            `🔑 *Key Details*\n\n` +
            `🔑 *Key*: \`${key}\`\n` +
            `📋 *Type*: ${KEY_TYPES[keyData.keyType] || 'Unknown'}\n` +
            `⏱️ *Validity*: ${formatExpiration(keyData.expiresAt, keyData.isLifetime, keyData.validityMinutes, !!keyData.chatId)}\n` +
            `👤 *User*: ${keyData.chatId || 'Not assigned'}\n` +
            `🌐 *IP*: ${keyData.userIpAddress || 'Not assigned'}\n` +
            `📝 *Notes*: ${keyData.notes || 'None'}\n` +
            `📊 *Status*: ${keyData.status || 'Unknown'}`,
            {
                parse_mode: 'Markdown',
                reply_markup: { keyboard: [['🏠 Main Menu']], resize_keyboard: true }
            }
        );
    } catch (error) {
        console.error(`Error debugging key ${key}:`, error.message);
        bot.sendMessage(chatId, "❌ Database error. Please try again later or contact support.", {
            reply_markup: { keyboard: [['🏠 Main Menu']], resize_keyboard: true }
        });
    }
});

bot.on('callback_query', async (callbackQuery) => {
    const action = callbackQuery.data;
    const chatId = callbackQuery.message.chat.id;
    const userId = callbackQuery.from.id;
    const messageId = callbackQuery.message.message_id;

    try {
        if (action.startsWith('page_')) {
            const [, keyType, pageNum] = action.split('_');
            const page = parseInt(pageNum);
            
            if (userStates[userId] && userStates[userId].state === 'listing_keys') {
                userStates[userId].currentPage = page;
                await showKeysPage(chatId, userId, keyType, page, messageId);
            }
        }
        
        if (action.startsWith('list_')) {
            const keyType = action.replace('list_', '');
            if (userStates[userId] && userStates[userId].state === 'listing_keys') {
                userStates[userId].selectedKeyType = keyType;
                userStates[userId].currentPage = 0;
                
                await showKeysPage(chatId, userId, keyType, 0, messageId);
            }
            return;
        }
        
        if (action === 'back_to_admin') {
            delete userStates[userId];
            try {
                await bot.deleteMessage(chatId, messageId);
            } catch (e) {}
            bot.sendMessage(chatId, "👮‍♂️ *Admin Panel*", {
                parse_mode: 'Markdown',
                reply_markup: getAdminPanelKeyboard()
            });
            return;
        }
        
        if (action === 'cancel_action') {
            delete userStates[userId];
            try {
                await bot.editMessageText(
                    "❌ Operation cancelled.",
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        reply_markup: {
                            inline_keyboard: [[{ text: '🔙 Back to Admin', callback_data: 'back_to_admin' }]]
                        }
                    }
                );
            } catch (e) {}
            return;
        }
        
        if (action.startsWith('create_mode_')) {
            const mode = action.replace('create_mode_', '');
            if (userStates[userId] && userStates[userId].state === 'creating_key') {
                userStates[userId].keyMode = mode;
                userStates[userId].step = 'type';
                
                await bot.editMessageText(
                    `🔑 *Create New Key*\n\n*Step 2: Key Type*\n\nMode: ${mode === 'single' ? 'Single Key' : 'Multiple Keys'}\n\nPlease select key type:`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [
                                [{ text: '⭐ Premium Key', callback_data: 'create_type_premium' },
                                 { text: '🎁 Free Key', callback_data: 'create_type_free' }],
                                [{ text: '❌ Cancel', callback_data: 'cancel_action' }]
                            ]
                        }
                    }
                );
            }
            return;
        }
        
        if (action.startsWith('create_type_')) {
            const type = action.replace('create_type_', '');
            if (userStates[userId] && userStates[userId].state === 'creating_key') {
                userStates[userId].keyType = type;
                userStates[userId].step = 'validity';
                
                const validityOptions = Object.entries(VALIDITY_PERIODS).map(([value, label]) => ({
                    text: label,
                    callback_data: `create_validity_${value}`
                }));
                
                const rows = [];
                for (let i = 0; i < validityOptions.length; i += 2) {
                    rows.push(validityOptions.slice(i, i + 2));
                }
                rows.push([{ text: '❌ Cancel', callback_data: 'cancel_action' }]);
                
                await bot.editMessageText(
                    `🔑 *Create New Key*\n\n*Step 3: Validity Period*\n\nMode: ${userStates[userId].keyMode === 'single' ? 'Single Key' : 'Multiple Keys'}\nType: ${type === 'premium' ? 'Premium' : 'Free'}\n\nSelect validity period:`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: { inline_keyboard: rows }
                    }
                );
            }
            return;
        }
        
        // Create Key Validity Selection
        if (action.startsWith('create_validity_')) {
            const validity = action.replace('create_validity_', '');
            if (userStates[userId] && userStates[userId].state === 'creating_key') {
                userStates[userId].validity = parseInt(validity);
                userStates[userId].step = 'limits';
                
                await bot.editMessageText(
                    `🔑 *Create New Key*\n\n*Step 4: Limits*\n\nValidity: ${VALIDITY_PERIODS[validity]}\n\nEnable User Limit (1 key per user)?`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [
                                [{ text: '✅ Yes', callback_data: 'create_userlimit_yes' },
                                 { text: '❌ No', callback_data: 'create_userlimit_no' }],
                                [{ text: '❌ Cancel', callback_data: 'cancel_action' }]
                            ]
                        }
                    }
                );
            }
            return;
        }
        
        // User Limit Selection
        if (action.startsWith('create_userlimit_')) {
            const limit = action.replace('create_userlimit_', '');
            if (userStates[userId] && userStates[userId].state === 'creating_key') {
                userStates[userId].userLimit = limit === 'yes';
                userStates[userId].step = 'iplimit';
                
                await bot.editMessageText(
                    `🔑 *Create New Key*\n\n*Step 5: IP Limit*\n\nUser Limit: ${limit === 'yes' ? 'Enabled' : 'Disabled'}\n\nEnable IP Limit (1 key per network IP)?`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [
                                [{ text: '✅ Yes', callback_data: 'create_iplimit_yes' },
                                 { text: '❌ No', callback_data: 'create_iplimit_no' }],
                                [{ text: '❌ Cancel', callback_data: 'cancel_action' }]
                            ]
                        }
                    }
                );
            }
            return;
        }
        
        // IP Limit Selection
        if (action.startsWith('create_iplimit_')) {
            const limit = action.replace('create_iplimit_', '');
            if (userStates[userId] && userStates[userId].state === 'creating_key') {
                userStates[userId].ipLimit = limit === 'yes';
                userStates[userId].step = 'notes';
                
                await bot.editMessageText(
                    `🔑 *Create New Key*\n\n*Step 6: Notes (Optional)*\n\nIP Limit: ${limit === 'yes' ? 'Enabled' : 'Disabled'}\n\nEnter notes for this key (or skip):`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [
                                [{ text: '⏭️ Skip Notes', callback_data: 'create_skip_notes' }],
                                [{ text: '❌ Cancel', callback_data: 'cancel_action' }]
                            ]
                        }
                    }
                );
                
                userStates[userId].state = 'awaiting_create_notes';
            }
            return;
        }
        
        // Skip Notes
        if (action === 'create_skip_notes') {
            if (userStates[userId] && (userStates[userId].state === 'awaiting_create_notes' || userStates[userId].state === 'creating_key')) {
                userStates[userId].notes = '';
                await finalizeKeyCreation(chatId, userId, messageId);
            }
            return;
        }
        
        // Confirm Delete
        if (action === 'confirm_delete') {
            if (userStates[userId] && userStates[userId].state === 'confirm_delete') {
                const keyName = userStates[userId].selectedKey;
                
                await firebaseManager.deleteKey(keyName);
                
                await bot.editMessageText(
                    `✅ Key \`${keyName}\` has been deleted successfully.`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [[{ text: '🔙 Back to Admin', callback_data: 'back_to_admin' }]]
                        }
                    }
                );
                
                delete userStates[userId];
            }
            return;
        }
        
        // Confirm Move
        if (action.startsWith('move_to_')) {
            const newType = action.replace('move_to_', '');
            if (userStates[userId] && userStates[userId].state === 'confirm_move') {
                const keyName = userStates[userId].selectedKey;
                
                await firebaseManager.updateKey(keyName, { keyType: newType });
                
                await bot.editMessageText(
                    `✅ Key \`${keyName}\` moved to *${newType === 'premium' ? 'Premium' : 'Free'}* successfully.`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [[{ text: '🔙 Back to Admin', callback_data: 'back_to_admin' }]]
                        }
                    }
                );
                
                delete userStates[userId];
            }
            return;
        }
        
        if (action.startsWith('reactivate_')) {
            const validityChoice = action.replace('reactivate_', '');
            if (userStates[userId] && userStates[userId].state === 'confirm_reactivate') {
                const keyName = userStates[userId].selectedKey;
                const keyData = await firebaseManager.getKey(keyName);
                
                let updates = {
                    chatId: null,
                    activatedAt: null,
                    userIpAddress: null,
                    expiresAt: null,
                    status: "active"
                };
                
                if (validityChoice === 'keep_original') {
                    if (keyData.isLifetime) {
                        updates.validityMinutes = 0;
                        updates.isLifetime = true;
                    } else {
                        updates.validityMinutes = keyData.validityMinutes;
                        updates.isLifetime = false;
                    }
                } else {
                    const minutes = parseInt(validityChoice);
                    if (minutes === 0) {
                        updates.validityMinutes = 0;
                        updates.isLifetime = true;
                    } else {
                        updates.validityMinutes = minutes;
                        updates.isLifetime = false;
                    }
                }
                
                await firebaseManager.updateKey(keyName, updates);
                
                await bot.editMessageText(
                    `✅ Key \`${keyName}\` reactivated successfully.`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [[{ text: '🔙 Back to Admin', callback_data: 'back_to_admin' }]]
                        }
                    }
                );
                
                delete userStates[userId];
            }
            return;
        }
        
        // Edit Key Actions
        if (action === 'edit_notes') {
            if (userStates[userId] && userStates[userId].state === 'editing_key') {
                userStates[userId].step = 'input_notes';
                userStates[userId].state = 'awaiting_edit_notes';
                
                await bot.editMessageText(
                    `📝 *Edit Notes*\n\nKey: \`${userStates[userId].selectedKey}\`\n\nEnter new notes (or send 'clear' to remove notes):`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [[{ text: '❌ Cancel', callback_data: 'cancel_action' }]]
                        }
                    }
                );
            }
            return;
        }
        
        if (action === 'edit_expiration') {
            if (userStates[userId] && userStates[userId].state === 'editing_key') {
                userStates[userId].step = 'select_expiration';
                
                const expOptions = [
                    [{ text: 'Add 30 Minutes', callback_data: 'edit_exp_30' },
                     { text: 'Add 1 Day', callback_data: 'edit_exp_1440' }],
                    [{ text: 'Add 1 Week', callback_data: 'edit_exp_10080' },
                     { text: 'Add 1 Month', callback_data: 'edit_exp_43200' }],
                    [{ text: 'Reset to Original', callback_data: 'edit_exp_reset' }],
                    [{ text: '❌ Cancel', callback_data: 'cancel_action' }]
                ];
                
                await bot.editMessageText(
                    `⏱️ *Adjust Expiration*\n\nKey: \`${userStates[userId].selectedKey}\`\n\nSelect adjustment:`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: { inline_keyboard: expOptions }
                    }
                );
            }
            return;
        }
        
        if (action.startsWith('edit_exp_')) {
            const adjustment = action.replace('edit_exp_', '');
            if (userStates[userId] && userStates[userId].state === 'editing_key') {
                const keyName = userStates[userId].selectedKey;
                const keyData = await firebaseManager.getKey(keyName);
                
                let updates = {};
                
                if (adjustment === 'reset') {
                    if (!keyData.isLifetime && keyData.validityMinutes) {
                        updates.expiresAt = Date.now() + (keyData.validityMinutes * 60000);
                    }
                } else {
                    const minutesToAdd = parseInt(adjustment);
                    if (keyData.expiresAt) {
                        updates.expiresAt = keyData.expiresAt + (minutesToAdd * 60000);
                    } else {
                        updates.expiresAt = Date.now() + (minutesToAdd * 60000);
                    }
                }
                
                await firebaseManager.updateKey(keyName, updates);
                
                await bot.editMessageText(
                    `✅ Key \`${keyName}\` expiration updated successfully.`,
                    {
                        chat_id: chatId,
                        message_id: messageId,
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: [[{ text: '🔙 Back to Admin', callback_data: 'back_to_admin' }]]
                        }
                    }
                );
                
                delete userStates[userId];
            }
            return;
        }
        
        if (action.startsWith('remove_expired_')) {
            const keyType = action.replace('remove_expired_', '');
            await handleBulkDelete(chatId, userId, messageId, keyType, 'expired');
            return;
        }
        
        if (action.startsWith('remove_active_')) {
            const keyType = action.replace('remove_active_', '');
            await handleBulkDelete(chatId, userId, messageId, keyType, 'active');
            return;
        }
        
        await bot.answerCallbackQuery(callbackQuery.id);
        
    } catch (error) {
        console.error('Callback query error:', error);
        await bot.answerCallbackQuery(callbackQuery.id, { 
            text: 'Error processing action', 
            show_alert: true 
        });
    }
});

async function showKeysPage(chatId, userId, keyType, page = 0, editMessageId = null) {
    try {
        const keysData = await firebaseManager.getAllKeys();
        const now = Date.now();
        
        let filteredKeys = Object.entries(keysData).filter(([key, data]) => {
            if (keyType === 'all') return true;
            return data.keyType === keyType;
        });
        
        if (filteredKeys.length === 0) {
            const message = `📋 *${keyType === 'all' ? 'All' : KEY_TYPES[keyType]} Keys*\n\nNo keys found.`;
            
            if (editMessageId) {
                await bot.editMessageText(message, {
                    chat_id: chatId,
                    message_id: editMessageId,
                    parse_mode: 'Markdown',
                    reply_markup: { inline_keyboard: [[{ text: '🔙 Back', callback_data: 'back_to_admin' }]] }
                });
            } else {
                await bot.sendMessage(chatId, message, {
                    parse_mode: 'Markdown',
                    reply_markup: { inline_keyboard: [[{ text: '🔙 Back', callback_data: 'back_to_admin' }]] }
                });
            }
            return;
        }
        
        const totalPages = Math.ceil(filteredKeys.length / KEYS_PER_PAGE);
        const startIndex = page * KEYS_PER_PAGE;
        const endIndex = startIndex + KEYS_PER_PAGE;
        const pageKeys = filteredKeys.slice(startIndex, endIndex);
        
        let message = `📋 *${keyType === 'all' ? 'All' : KEY_TYPES[keyType]} Keys*`;
        message += `\n📄 Page ${page + 1} of ${totalPages}`;
        message += `\n📊 Total: ${filteredKeys.length} keys\n\n`;
        
        pageKeys.forEach(([key, data], index) => {
            const isAssigned = !!data.chatId;
            const isExpired = !data.isLifetime && data.expiresAt && data.expiresAt < now;
            
            let statusEmoji = '✅';
            let statusText = 'Active';
            if (isExpired) {
                statusEmoji = '⏰';
                statusText = 'Expired';
            } else if (isAssigned) {
                statusEmoji = '👤';
                statusText = 'Used';
            }
            
            const expirationText = formatExpiration(data.expiresAt, data.isLifetime, data.validityMinutes, isAssigned);
            const userIpText = data.chatId ? `${data.chatId}${data.userIpAddress ? ` (${data.userIpAddress})` : ''}` : 'Not assigned';
            
            message += `—${startIndex + index + 1}—\n`;
            message += `🔑 \`${key}\`\n`;
            message += `📋 ${KEY_TYPES[data.keyType] || 'Unknown'} | ⏱️ ${expirationText}\n`;
            message += `👤 ${userIpText}\n`;
            message += `${statusEmoji} ${statusText}\n\n`;
        });
        
        const inlineKeyboard = [];
        
        const navRow = [];
        if (page > 0) {
            navRow.push({ text: '◀️ Previous', callback_data: `page_${keyType}_${page - 1}` });
        }
        navRow.push({ text: `📄 ${page + 1}/${totalPages}`, callback_data: 'none' });
        if (page < totalPages - 1) {
            navRow.push({ text: 'Next ▶️', callback_data: `page_${keyType}_${page + 1}` });
        }
        inlineKeyboard.push(navRow);
        inlineKeyboard.push([{ text: '🔙 Back to Admin', callback_data: 'back_to_admin' }]);
        
        const replyMarkup = { inline_keyboard: inlineKeyboard };
        
        if (editMessageId) {
            await bot.editMessageText(message, {
                chat_id: chatId,
                message_id: editMessageId,
                parse_mode: 'Markdown',
                reply_markup: replyMarkup
            });
        } else {
            await bot.sendMessage(chatId, message, {
                parse_mode: 'Markdown',
                reply_markup: replyMarkup
            });
        }
        
    } catch (error) {
        console.error('Error showing keys page:', error);
        bot.sendMessage(chatId, "❌ Error loading keys. Please try again.", {
            reply_markup: getAdminPanelKeyboard()
        });
    }
}

bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const text = msg.text;

    if (text.startsWith('/start') || text.startsWith('/help') || text.startsWith('/admin') || 
        text.startsWith('/logout') || text.startsWith('/debugkey')) {
        return;
    }

    try {
        if (userStates[userId] && userStates[userId].state === 'awaiting_password') {
            if (text === '❌ Cancel') {
                delete userStates[userId];
                bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getMainMenuKeyboard(userId) });
                return;
            }
            
            if (text === ADMIN_PASSWORD) {
                ADMIN_IDS.push(userId);
                delete userStates[userId];
                bot.sendMessage(chatId, "✅ Admin login successful! You now have access to admin commands.", {
                    reply_markup: getAdminPanelKeyboard()
                });
            } else {
                bot.sendMessage(chatId, "❌ Invalid password. Please try again.", {
                    reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
                });
            }
            return;
        }

        if (text === '🏠 Main Menu') {
            delete userStates[userId];
            bot.sendMessage(chatId, "🏠 *Main Menu*\n\nPlease select an option:", {
                parse_mode: 'Markdown',
                reply_markup: getMainMenuKeyboard(userId)
            });
            return;
        }
        
        if (text === '❌ Cancel') {
            delete userStates[userId];
            bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getMainMenuKeyboard(userId) });
            return;
        }

        if (text === 'ℹ️ Help') {
            bot.sendMessage(chatId, 
                "🔑 *License Key Manager Bot Help*\n\n" +
                "*Admin Commands:*\n" +
                "/admin - Admin login\n" +
                "/createkey - Create a new license key\n" +
                "/listkeys - List all keys\n" +
                "/stats - Show key statistics\n" +
                "/deletekey - Delete a key\n" +
                "/movekey - Move a key between types\n" +
                "/reactivate - Reactivate a key\n" +
                "/editkey - Edit a key\n" +
                "/removeexpired - Remove all expired keys\n" +
                "/removeactive - Remove all active keys\n" +
                "/debugkey <key> - Debug a specific key\n" +
                "/logout - Admin logout",
                { 
                    parse_mode: 'Markdown',
                    reply_markup: { keyboard: [['🏠 Main Menu']], resize_keyboard: true }
                }
            );
            return;
        }

        if (text === '👮‍♂️ Admin Panel') {
            if (!isAdmin(userId)) {
                userStates[userId] = { state: 'awaiting_password' };
                bot.sendMessage(chatId, "🔐 Please enter the admin password:", {
                    reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
                });
                return;
            }
            
            bot.sendMessage(chatId, "👮‍♂️ *Admin Panel*\n\nPlease select an option:", {
                parse_mode: 'Markdown',
                reply_markup: getAdminPanelKeyboard()
            });
            return;
        }

        if (text === '🚪 Logout') {
            if (isAdmin(userId)) {
                const index = ADMIN_IDS.indexOf(userId);
                if (index > -1) {
                    ADMIN_IDS.splice(index, 1);
                }
                bot.sendMessage(chatId, "✅ You have been logged out as admin.", {
                    reply_markup: getMainMenuKeyboard(userId)
                });
            } else {
                bot.sendMessage(chatId, "⛔ You are not logged in as admin.", {
                    reply_markup: getMainMenuKeyboard(userId)
                });
            }
            return;
        }

        if (!isAdmin(userId)) {
            return;
        }

        if (text === '🔑 Create Key') {
            userStates[userId] = { 
                state: 'creating_key',
                step: 'mode'
            };
            bot.sendMessage(chatId, "🔑 *Create New Key*\n\n*Step 1: Key Creation Mode*\n\nPlease select:", {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [
                        [{ text: 'Single Key', callback_data: 'create_mode_single' }, 
                         { text: 'Multiple Keys', callback_data: 'create_mode_multiple' }]
                    ]
                }
            });
            return;
        }

        if (text === '📋 List Keys') {
            userStates[userId] = { 
                state: 'listing_keys',
                currentPage: 0
            };
            
            bot.sendMessage(chatId, "📋 *List Keys*\n\nPlease select key type to view:", {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [
                        [{ text: '⭐ Premium Keys', callback_data: 'list_premium' },
                         { text: '🎁 Free Keys', callback_data: 'list_free' }],
                        [{ text: '📊 All Keys', callback_data: 'list_all' }]
                    ]
                }
            });
            return;
        }

        if (text === '📊 Statistics') {
            await showStatistics(chatId, userId);
            return;
        }

        if (text === '🗑️ Delete Key') {
            userStates[userId] = { state: 'awaiting_delete_key' };
            bot.sendMessage(chatId, "🗑️ *Delete Key*\n\nPlease enter the key name to delete:", {
                parse_mode: 'Markdown',
                reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
            });
            return;
        }

        if (text === '🔄 Move Key') {
            userStates[userId] = { state: 'awaiting_move_key' };
            bot.sendMessage(chatId, "🔄 *Move Key*\n\nPlease enter the key name to move:", {
                parse_mode: 'Markdown',
                reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
            });
            return;
        }

        if (text === '♻️ Reactivate Key') {
            userStates[userId] = { state: 'awaiting_reactivate_key' };
            bot.sendMessage(chatId, "♻️ *Reactivate Key*\n\nPlease enter the key name to reactivate:", {
                parse_mode: 'Markdown',
                reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
            });
            return;
        }

        if (text === '✏️ Edit Key') {
            userStates[userId] = { state: 'awaiting_edit_key' };
            bot.sendMessage(chatId, "✏️ *Edit Key*\n\nPlease enter the key name to edit:", {
                parse_mode: 'Markdown',
                reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
            });
            return;
        }

        if (text === '🔍 Debug Key') {
            userStates[userId] = { state: 'awaiting_debug_key' };
            bot.sendMessage(chatId, "🔍 *Debug Key*\n\nPlease enter the key to debug:", {
                parse_mode: 'Markdown',
                reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
            });
            return;
        }

        if (text === '🗑️ Remove Expired') {
            userStates[userId] = { state: 'remove_expired_selection' };
            bot.sendMessage(chatId, "🗑️ *Remove Expired Keys*\n\nPlease select the key type:", {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [
                        [{ text: 'Premium Keys', callback_data: 'remove_expired_premium' },
                         { text: 'Free Keys', callback_data: 'remove_expired_free' }],
                        [{ text: 'All Keys', callback_data: 'remove_expired_all' }]
                    ]
                }
            });
            return;
        }

        if (text === '🗑️ Remove Active') {
            userStates[userId] = { state: 'remove_active_selection' };
            bot.sendMessage(chatId, "🗑️ *Remove Active Keys*\n\nPlease select the key type:", {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [
                        [{ text: 'Premium Keys', callback_data: 'remove_active_premium' },
                         { text: 'Free Keys', callback_data: 'remove_active_free' }],
                        [{ text: 'All Keys', callback_data: 'remove_active_all' }]
                    ]
                }
            });
            return;
        }

        if (userStates[userId] && userStates[userId].state === 'awaiting_delete_key') {
            if (text === '❌ Cancel') {
                delete userStates[userId];
                bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getAdminPanelKeyboard() });
                return;
            }
            
            const keyName = text.trim().toUpperCase();
            await showDeleteKeyModal(chatId, userId, keyName);
            return;
        }

        if (userStates[userId] && userStates[userId].state === 'awaiting_move_key') {
            if (text === '❌ Cancel') {
                delete userStates[userId];
                bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getAdminPanelKeyboard() });
                return;
            }
            
            const keyName = text.trim().toUpperCase();
            await showMoveKeyModal(chatId, userId, keyName);
            return;
        }

        if (userStates[userId] && userStates[userId].state === 'awaiting_reactivate_key') {
            if (text === '❌ Cancel') {
                delete userStates[userId];
                bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getAdminPanelKeyboard() });
                return;
            }
            
            const keyName = text.trim().toUpperCase();
            await showReactivateKeyModal(chatId, userId, keyName);
            return;
        }

        if (userStates[userId] && userStates[userId].state === 'awaiting_edit_key') {
            if (text === '❌ Cancel') {
                delete userStates[userId];
                bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getAdminPanelKeyboard() });
                return;
            }
            
            const keyName = text.trim().toUpperCase();
            await showEditKeyModal(chatId, userId, keyName);
            return;
        }

        if (userStates[userId] && userStates[userId].state === 'awaiting_debug_key') {
            if (text === '❌ Cancel') {
                delete userStates[userId];
                bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getAdminPanelKeyboard() });
                return;
            }

            const key = text.trim().toUpperCase();
            const keyData = await firebaseManager.getKey(key);
            if (!keyData) {
                bot.sendMessage(chatId, `⚠️ Key \`${key}\` not found in the database.`, { parse_mode: 'Markdown' });
                return;
            }
            bot.sendMessage(chatId, 
                `🔑 *Key Details*\n\n` +
                `🔑 *Key*: \`${key}\`\n` +
                `📋 *Type*: ${KEY_TYPES[keyData.keyType] || 'Unknown'}\n` +
                `⏱️ *Validity*: ${formatExpiration(keyData.expiresAt, keyData.isLifetime, keyData.validityMinutes, !!keyData.chatId)}\n` +
                `👤 *User*: ${keyData.chatId || 'Not assigned'}\n` +
                `🌐 *IP*: ${keyData.userIpAddress || 'Not assigned'}\n` +
                `📝 *Notes*: ${keyData.notes || 'None'}\n` +
                `📊 *Status*: ${keyData.status || 'Unknown'}`,
                { parse_mode: 'Markdown', reply_markup: { keyboard: [['🏠 Main Menu']], resize_keyboard: true } }
            );
            delete userStates[userId];
            return;
        }

        if (userStates[userId] && userStates[userId].state === 'awaiting_single_key_name') {
            const keyName = text.trim().toUpperCase();
            
            if (keyName.length < 5) {
                bot.sendMessage(chatId, "⚠️ Key name must be at least 5 characters long.");
                return;
            }
            
            const existingKey = await firebaseManager.getKey(keyName);
            if (existingKey) {
                bot.sendMessage(chatId, `⚠️ Key \`${keyName}\` already exists.`, { parse_mode: 'Markdown' });
                return;
            }
            
            const keyData = userStates[userId].keyData;
            
            if (await firebaseManager.createKey(keyName, keyData)) {
                bot.sendMessage(chatId, 
                    `✅ *Key Created Successfully*\n\n` +
                    `🔑 *Key*: \`${keyName}\`\n` +
                    `📋 *Type*: ${KEY_TYPES[keyData.keyType]}\n` +
                    `⏱️ *Validity*: ${VALIDITY_PERIODS[keyData.validityMinutes.toString()]}\n` +
                    `👤 *User Limit*: ${keyData.userLimit ? 'Enabled' : 'Disabled'}\n` +
                    `🌐 *IP Limit*: ${keyData.ipLimit ? 'Enabled' : 'Disabled'}\n` +
                    `📝 *Notes*: ${keyData.notes || 'None'}`,
                    { 
                        parse_mode: 'Markdown', 
                        reply_markup: getAdminPanelKeyboard()
                    }
                );
            } else {
                bot.sendMessage(chatId, `❌ Failed to create key.`, { parse_mode: 'Markdown' });
            }
            
            delete userStates[userId];
            return;
        }
        
        if (userStates[userId] && userStates[userId].state === 'awaiting_multiple_keys_prefix') {
            const prefix = text.trim().toUpperCase();
            
            if (prefix.length < 3) {
                bot.sendMessage(chatId, "⚠️ Prefix must be at least 3 characters long.");
                return;
            }
            
            userStates[userId].keyPrefix = prefix;
            userStates[userId].state = 'awaiting_multiple_keys_count';
            
            bot.sendMessage(chatId, 
                `🔑 *Create Multiple Keys*\n\n*Step B: Number of Keys*\n\nPrefix: ${prefix}\n\nEnter number of keys to generate (1-100):`,
                {
                    parse_mode: 'Markdown',
                    reply_markup: { keyboard: [['❌ Cancel']], resize_keyboard: true }
                }
            );
            return;
        }
        
        // Awaiting multiple keys count
        if (userStates[userId] && userStates[userId].state === 'awaiting_multiple_keys_count') {
            if (text === '❌ Cancel') {
                delete userStates[userId];
                bot.sendMessage(chatId, "Operation cancelled.", { reply_markup: getAdminPanelKeyboard() });
                return;
            }
            
            const count = parseInt(text);
            
            if (isNaN(count) || count < 1 || count > 100) {
                bot.sendMessage(chatId, "⚠️ Please enter a valid number between 1 and 100.");
                return;
            }
            
            const prefix = userStates[userId].keyPrefix;
            const keyData = userStates[userId].keyData;
            
            const createdKeys = [];
            const errors = [];
            
            for (let i = 0; i < count; i++) {
                const keyName = `${prefix}_${generateRandomKey(8)}`;
                if (await firebaseManager.createKey(keyName, keyData)) {
                    createdKeys.push(keyName);
                } else {
                    errors.push(keyName);
                }
            }
            
            let message = `✅ *Keys Created Successfully*\n\n`;
            message += `📋 *Type*: ${KEY_TYPES[keyData.keyType]}\n`;
            message += `🔑 *Count*: ${createdKeys.length}/${count} keys created\n\n`;
            
            if (createdKeys.length > 0) {
                message += `📝 *Created Keys*:\n`;
                message += createdKeys.slice(0, 10).join(', ');
                if (createdKeys.length > 10) {
                    message += `\n...and ${createdKeys.length - 10} more`;
                }
            }
            
            if (errors.length > 0) {
                message += `\n\n❌ *Failed*: ${errors.length} keys`;
            }
            
            bot.sendMessage(chatId, message, { 
                parse_mode: 'Markdown', 
                reply_markup: getAdminPanelKeyboard()
            });
            
            delete userStates[userId];
            return;
        }
        
        if (userStates[userId] && userStates[userId].state === 'awaiting_create_notes') {
            let notes = text.trim();
            if (notes.toLowerCase() === 'clear') notes = '';
            
            userStates[userId].notes = notes;
            userStates[userId].state = 'creating_key';
            
            await finalizeKeyCreation(chatId, userId, null);
            return;
        }
        
        if (userStates[userId] && userStates[userId].state === 'awaiting_edit_notes') {
            let notes = text.trim();
            if (notes.toLowerCase() === 'clear') notes = '';
            
            const keyName = userStates[userId].selectedKey;
            
            await firebaseManager.updateKey(keyName, { notes: notes });
            
            bot.sendMessage(chatId, 
                `✅ Notes updated for key \`${keyName}\`.`,
                { 
                    parse_mode: 'Markdown', 
                    reply_markup: getAdminPanelKeyboard()
                }
            );
            
            delete userStates[userId];
            return;
        }
        
        if (text === '⬅️ Back') {
            delete userStates[userId];
            bot.sendMessage(chatId, "Returning to Admin Panel.", { reply_markup: getAdminPanelKeyboard() });
            return;
        }

    } catch (error) {
        console.error('Message handling error:', error);
        bot.sendMessage(chatId, "❌ An error occurred. Please try again.", {
            reply_markup: getMainMenuKeyboard(userId)
        });
    }
});


async function showStatistics(chatId, userId) {
    try {
        const keysData = await firebaseManager.getAllKeys();
        const now = Date.now();
        
        const stats = {
            total: Object.keys(keysData).length,
            premium: { total: 0, active: 0, used: 0, expired: 0 },
            free: { total: 0, active: 0, used: 0, expired: 0 }
        };
        
        for (const [key, data] of Object.entries(keysData)) {
            const keyType = data.keyType || '';
            if (!stats[keyType]) continue;
            
            stats[keyType].total++;
            
            const isExpired = !data.isLifetime && data.expiresAt && data.expiresAt < now;
            const isUsed = !!data.chatId;
            
            if (isExpired) stats[keyType].expired++;
            else if (isUsed) stats[keyType].used++;
            else stats[keyType].active++;
        }
        
        const message = 
            "📊 *Key Statistics*\n\n" +
            `🔑 *Total Keys*: ${stats.total}\n\n` +
            "⭐ *Premium Keys*\n" +
            `  📋 Total: ${stats.premium.total}\n` +
            `  ✅ Active: ${stats.premium.active}\n` +
            `  👤 Used: ${stats.premium.used}\n` +
            `  ⏰ Expired: ${stats.premium.expired}\n\n` +
            "🎁 *Free Keys*\n" +
            `  📋 Total: ${stats.free.total}\n` +
            `  ✅ Active: ${stats.free.active}\n` +
            `  👤 Used: ${stats.free.used}\n` +
            `  ⏰ Expired: ${stats.free.expired}`;
        
        bot.sendMessage(chatId, message, { 
            parse_mode: 'Markdown', 
            reply_markup: { inline_keyboard: [[{ text: '🔙 Back', callback_data: 'back_to_admin' }]] }
        });
    } catch (error) {
        console.error('Error showing statistics:', error);
        bot.sendMessage(chatId, "❌ Error loading statistics.", {
            reply_markup: getAdminPanelKeyboard()
        });
    }
}

async function showDeleteKeyModal(chatId, userId, keyName) {
    const keyData = await firebaseManager.getKey(keyName);
    if (!keyData) {
        bot.sendMessage(chatId, `⚠️ Key \`${keyName}\` not found.`, { parse_mode: 'Markdown' });
        return;
    }
    
    userStates[userId] = { 
        state: 'confirm_delete', 
        selectedKey: keyName 
    };
    
    bot.sendMessage(chatId, 
        `🗑️ *Confirm Deletion*\n\n` +
        `Are you sure you want to delete key \`${keyName}\`?\n\n` +
        `📋 *Type*: ${KEY_TYPES[keyData.keyType] || 'Unknown'}\n` +
        `⚠️ This action cannot be undone!`,
        {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: [
                    [{ text: '✅ Yes, Delete', callback_data: 'confirm_delete' }, 
                     { text: '❌ Cancel', callback_data: 'cancel_action' }]
                ]
            }
        }
    );
}

async function showMoveKeyModal(chatId, userId, keyName) {
    const keyData = await firebaseManager.getKey(keyName);
    if (!keyData) {
        bot.sendMessage(chatId, `⚠️ Key \`${keyName}\` not found.`, { parse_mode: 'Markdown' });
        return;
    }
    
    userStates[userId] = { 
        state: 'confirm_move', 
        selectedKey: keyName 
    };
    
    const currentType = keyData.keyType === 'premium' ? 'Premium' : 'Free';
    const newType = keyData.keyType === 'premium' ? 'free' : 'premium';
    
    bot.sendMessage(chatId, 
        `🔄 *Move Key*\n\n` +
        `Key: \`${keyName}\`\n` +
        `Current: *${currentType}*\n\n` +
        `Move to:`,
        {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: [
                    [{ text: `${newType === 'premium' ? '⭐ Premium' : '🎁 Free'} Key`, callback_data: `move_to_${newType}` }],
                    [{ text: '❌ Cancel', callback_data: 'cancel_action' }]
                ]
            }
        }
    );
}

async function showReactivateKeyModal(chatId, userId, keyName) {
    const keyData = await firebaseManager.getKey(keyName);
    if (!keyData) {
        bot.sendMessage(chatId, `⚠️ Key \`${keyName}\` not found.`, { parse_mode: 'Markdown' });
        return;
    }
    
    userStates[userId] = { 
        state: 'confirm_reactivate', 
        selectedKey: keyName 
    };
    
    const validityOptions = Object.entries(VALIDITY_PERIODS).map(([value, label]) => ({
        text: label,
        callback_data: `reactivate_${value}`
    }));
    
    validityOptions.push({ text: 'Keep Original Validity', callback_data: 'reactivate_keep_original' });
    
    const rows = [];
    for (let i = 0; i < validityOptions.length; i += 2) {
        rows.push(validityOptions.slice(i, i + 2));
    }
    rows.push([{ text: '❌ Cancel', callback_data: 'cancel_action' }]);
    
    bot.sendMessage(chatId, 
        `♻️ *Reactivate Key*\n\n` +
        `Key: \`${keyName}\`\n\n` +
        `This will unassign the current user and reset the expiration.\n\n` +
        `Select new validity period:`,
        {
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: rows }
        }
    );
}

async function showEditKeyModal(chatId, userId, keyName) {
    const keyData = await firebaseManager.getKey(keyName);
    if (!keyData) {
        bot.sendMessage(chatId, `⚠️ Key \`${keyName}\` not found.`, { parse_mode: 'Markdown' });
        return;
    }
    
    userStates[userId] = { 
        state: 'editing_key', 
        selectedKey: keyName,
        step: 'menu'
    };
    
    bot.sendMessage(chatId, 
        `✏️ *Edit Key*\n\n` +
        `Editing: \`${keyName}\`\n\n` +
        `Current Notes: ${keyData.notes || 'None'}\n\n` +
        `What would you like to edit?`,
        {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: [
                    [{ text: '📝 Edit Notes', callback_data: 'edit_notes' }],
                    [{ text: '⏱️ Adjust Expiration', callback_data: 'edit_expiration' }],
                    [{ text: '❌ Cancel', callback_data: 'cancel_action' }]
                ]
            }
        }
    );
}

async function finalizeKeyCreation(chatId, userId, messageId) {
    const state = userStates[userId];
    if (!state) return;
    
    const now = Date.now();
    const keyData = {
        createdAt: now,
        expiresAt: null,
        validityMinutes: state.validity,
        userLimit: state.userLimit,
        ipLimit: state.ipLimit,
        keyType: state.keyType,
        isLifetime: state.validity === 0,
        status: "active",
        notes: state.notes || ""
    };
    
    if (state.keyMode === 'single') {
        state.state = 'awaiting_single_key_name';
        state.keyData = keyData;
        
        if (messageId) {
            await bot.editMessageText(
                `🔑 *Create Single Key*\n\n*Final Step*\n\nPlease enter the key name (minimum 5 characters):`,
                {
                    chat_id: chatId,
                    message_id: messageId,
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: [[{ text: '❌ Cancel', callback_data: 'cancel_action' }]]
                    }
                }
            );
        } else {
            bot.sendMessage(chatId, 
                `🔑 *Create Single Key*\n\n*Final Step*\n\nPlease enter the key name (minimum 5 characters):`,
                {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: [[{ text: '❌ Cancel', callback_data: 'cancel_action' }]]
                    }
                }
            );
        }
    } else {
        state.state = 'awaiting_multiple_keys_prefix';
        state.keyData = keyData;
        
        if (messageId) {
            await bot.editMessageText(
                `🔑 *Create Multiple Keys*\n\n*Step A: Key Prefix*\n\nEnter key prefix (e.g., PREMIUM):`,
                {
                    chat_id: chatId,
                    message_id: messageId,
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: [[{ text: '❌ Cancel', callback_data: 'cancel_action' }]]
                    }
                }
            );
        } else {
            bot.sendMessage(chatId, 
                `🔑 *Create Multiple Keys*\n\n*Step A: Key Prefix*\n\nEnter key prefix (e.g., PREMIUM):`,
                {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: [[{ text: '❌ Cancel', callback_data: 'cancel_action' }]]
                    }
                }
            );
        }
    }
}

async function handleBulkDelete(chatId, userId, messageId, keyType, mode) {
    try {
        const keysData = await firebaseManager.getAllKeys();
        const now = Date.now();
        
        let keysToDelete = [];
        let typeLabel = keyType === 'all' ? 'All' : KEY_TYPES[keyType];
        
        for (const [key, data] of Object.entries(keysData)) {
            const typeMatch = keyType === 'all' || data.keyType === keyType;
            
            if (!typeMatch) continue;
            
            if (mode === 'expired') {
                if (!data.isLifetime && data.expiresAt && data.expiresAt < now) {
                    keysToDelete.push(key);
                }
            } else if (mode === 'active') {
                if ((data.isLifetime || (data.expiresAt && data.expiresAt >= now)) && !data.chatId) {
                    keysToDelete.push(key);
                }
            }
        }
        
        if (keysToDelete.length === 0) {
            await bot.editMessageText(
                `⚠️ No ${mode} ${typeLabel.toLowerCase()} keys found to delete.`,
                {
                    chat_id: chatId,
                    message_id: messageId,
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: [[{ text: '🔙 Back', callback_data: 'back_to_admin' }]]
                    }
                }
            );
            return;
        }
        
        const modeLabel = mode === 'expired' ? 'Expired' : 'Active';
        
        await bot.editMessageText(
            `🗑️ *Confirm Bulk Deletion*\n\n` +
            `Are you sure you want to delete *${keysToDelete.length}* ${modeLabel.toLowerCase()} ${typeLabel.toLowerCase()} keys?\n\n` +
            `⚠️ This action cannot be undone!`,
            {
                chat_id: chatId,
                message_id: messageId,
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [
                        [{ text: `✅ Delete ${keysToDelete.length} Keys`, callback_data: `confirm_bulk_${mode}_${keyType}` },
                         { text: '❌ Cancel', callback_data: 'cancel_action' }]
                    ]
                }
            }
        );
        
        userStates[userId] = {
            state: 'pending_bulk_delete',
            keysToDelete: keysToDelete,
            mode: mode,
            keyType: keyType
        };
        
    } catch (error) {
        console.error('Error in bulk delete:', error);
        throw error;
    }
}

bot.on('polling_error', (error) => {
    console.error(`Polling error: ${error.code} - ${error.message}`);
    setTimeout(() => {
        console.log('Attempting to restart polling...');
        try {
            bot.startPolling();
        } catch (err) {
            console.error('Failed to restart polling:', err);
        }
    }, 5000);
});

bot.on('error', (error) => {
    console.error('Bot error:', error);
});

console.log('Bot started with clean interface - Action buttons removed from key listing...');
