// server.js
const express = require('express');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const bodyParser = require('body-parser');
const config = require('./config');

const app = express();
const PORT = config.PORT;
const API_KEY = config.API_KEY;

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Validasi API Key
app.use((req, res, next) => {
    if (req.path === '/status' && req.method === 'GET') {
        return next();
    }

    const apiKey = req.headers['x-api-key'] || req.query.api_key;
    
    if (!apiKey || apiKey !== API_KEY) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized: API Key tidak valid'
        });
    }
    
    next();
});

// Buat WhatsApp Client
const client = new Client({
    authStrategy: new LocalAuth()
});

let isReady = false;

// Event: QR Code
client.on('qr', (qr) => {
    console.log('═══════════════════════════════════════');
    console.log('SCAN QR CODE INI DENGAN WHATSAPP KAMU:');
    console.log('═══════════════════════════════════════');
    qrcode.generate(qr, { small: true });
});

// Event: Ready
client.on('ready', () => {
    console.log('✅ WhatsApp Client siap digunakan!');
    isReady = true;
});

// Event: Disconnected
client.on('disconnected', () => {
    console.log('⚠️  WhatsApp Client terputus');
    isReady = false;
});

// Initialize WhatsApp
client.initialize();

// ==================== ROUTES ====================

// Route: Status
app.get('/status', (req, res) => {
    res.json({
        success: true,
        status: isReady ? 'ready' : 'not ready',
        message: isReady ? 'WhatsApp siap digunakan' : 'Scan QR code dulu'
    });
});

// Route: Kirim Pesan
app.post('/send-message', async (req, res) => {
    if (!isReady) {
        return res.status(503).json({
            success: false,
            message: 'WhatsApp belum siap, scan QR code dulu'
        });
    }

    const { phone, message } = req.body;

    if (!phone || !message) {
        return res.status(400).json({
            success: false,
            message: 'Parameter phone dan message wajib diisi'
        });
    }

    let formattedPhone = phone.replace(/[^0-9]/g, '');
    
    if (formattedPhone.startsWith('0')) {
        formattedPhone = '62' + formattedPhone.substring(1);
    }
    
    const chatId = formattedPhone + '@c.us';

    try {
        // Cek nomor terdaftar
        const isRegistered = await client.isRegisteredUser(chatId);
        
        if (!isRegistered) {
            return res.status(404).json({
                success: false,
                message: 'Nomor tidak terdaftar di WhatsApp',
                phone: formattedPhone
            });
        }

        // Kirim pesan
        await client.sendMessage(chatId, message);
        
        res.json({
            success: true,
            message: 'Pesan berhasil terkirim',
            data: {
                phone: formattedPhone,
                message: message,
                timestamp: new Date().toISOString()
            }
        });
        
        const dateTime = new Date().toLocaleString(); 
        console.log(`✅ [${dateTime}] Pesan terkirim ke ${formattedPhone}`);
        
    } catch (error) {
        console.error('❌ Error:', error.message);
        res.status(500).json({
            success: false,
            message: 'Gagal mengirim pesan',
            error: error.message
        });
    }
});

// Route: Broadcast
app.post('/send-broadcast', async (req, res) => {
    if (!isReady) {
        return res.status(503).json({
            success: false,
            message: 'WhatsApp belum siap'
        });
    }

    const { phones, message } = req.body;

    if (!phones || !Array.isArray(phones) || phones.length === 0 || !message) {
        return res.status(400).json({
            success: false,
            message: 'Parameter phones (array) dan message wajib diisi'
        });
    }

    const results = [];

    for (let phone of phones) {
        let formattedPhone = phone.replace(/[^0-9]/g, '');
        
        if (formattedPhone.startsWith('0')) {
            formattedPhone = '62' + formattedPhone.substring(1);
        }
        
        const chatId = formattedPhone + '@c.us';

        try {
            const isRegistered = await client.isRegisteredUser(chatId);
            
            if (!isRegistered) {
                results.push({ 
                    phone: formattedPhone, 
                    status: 'failed',
                    error: 'Nomor tidak terdaftar di WhatsApp'
                });
                continue;
            }

            await client.sendMessage(chatId, message);
            results.push({ 
                phone: formattedPhone, 
                status: 'success' 
            });
            console.log(`✅ Pesan terkirim ke ${formattedPhone}`);
            
            // Delay 1 detik per pesan untuk menghindari spam
            await new Promise(resolve => setTimeout(resolve, 1000));
            
        } catch (error) {
            results.push({ 
                phone: formattedPhone, 
                status: 'failed',
                error: error.message 
            });
            console.error(`❌ Gagal kirim ke ${formattedPhone}`);
        }
    }

    res.json({
        success: true,
        message: 'Broadcast selesai',
        total: phones.length,
        success_count: results.filter(r => r.status === 'success').length,
        failed_count: results.filter(r => r.status === 'failed').length,
        results: results
    });
});

// Start Server
app.listen(PORT, config.HOST, () => {
    console.log('═══════════════════════════════════════');
    console.log('🚀 WhatsApp API Server');
    console.log('═══════════════════════════════════════');
    console.log(`📍 Host: ${config.HOST}`);
    console.log(`📡 Port: ${PORT}`);
    console.log(`🔒 API Key: ${API_KEY.substring(0, 20)}...`);
    console.log('═══════════════════════════════════════');
    console.log(`📱 POST http://${config.HOST}:${PORT}/send-message`);
    console.log(`📡 POST http://${config.HOST}:${PORT}/send-broadcast`);
    console.log(`📊 GET  http://${config.HOST}:${PORT}/status`);
    console.log('═══════════════════════════════════════');
    console.log('⚠️  PENTING: Jangan share PORT dan API KEY!');
    console.log('═══════════════════════════════════════');
});