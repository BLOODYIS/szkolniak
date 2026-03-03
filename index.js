
// ===== DOTENV =====
require('dotenv').config();

console.log("TOKEN:", process.env.TOKEN); // tylko do sprawdzenia, że token się wczytał

const express = require('express');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const { Client, GatewayIntentBits } = require('discord.js');

const app = express();
app.set('view engine', 'ejs');
app.use(bodyParser.urlencoded({ extended: true }));

// ===== ENV =====
const TOKEN = process.env.TOKEN;
const ROLE_ID = process.env.ROLE_ID;

const CHANNEL_KARTKOWKI = process.env.CHANNEL_KARTKOWKI;
const CHANNEL_SPRAWDZIANY = process.env.CHANNEL_SPRAWDZIANY;
const CHANNEL_USTNE = process.env.CHANNEL_USTNE;

// ===== DISCORD =====
const client = new Client({
    intents: [GatewayIntentBits.Guilds]
});

// ===== DATABASE =====
const db = new sqlite3.Database('./database.sqlite');

db.run(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    data TEXT,
    rodzaj TEXT,
    przedmiot TEXT,
    discord_message_id TEXT,
    channel_id TEXT,
    reminded INTEGER DEFAULT 0
)`);

// ===== WYBÓR KANAŁU =====
function getChannelByType(rodzaj) {
    if (rodzaj === "kartkówka") return CHANNEL_KARTKOWKI;
    if (rodzaj === "sprawdzian") return CHANNEL_SPRAWDZIANY;
    if (rodzaj === "ustna") return CHANNEL_USTNE;
}

// ===== CHECKER (ODPORNY NA RESTART) =====
setInterval(() => {
    const now = new Date();

    db.all("SELECT * FROM events WHERE reminded = 0", async (err, rows) => {
        if (!rows) return;

        for (const event of rows) {
            const eventDate = new Date(event.data);
            const reminderDate = new Date(eventDate);
            reminderDate.setDate(reminderDate.getDate() - 2);

            if (now.toDateString() === reminderDate.toDateString()) {
                try {
                    const channel = await client.channels.fetch(event.channel_id);
                    await channel.send(
                        `<@&${ROLE_ID}> ⏰ Za 2 dni ${event.rodzaj} z ${event.przedmiot}!`
                    );

                    db.run(
                        "UPDATE events SET reminded = 1 WHERE id = ?",
                        [event.id]
                    );
                } catch (e) {
                    console.log("Błąd przypomnienia:", e);
                }
            }
        }
    });
}, 60000);

// ===== STRONA =====
app.get('/', (req, res) => {
    db.all("SELECT * FROM events ORDER BY data ASC", (err, rows) => {
        res.render('index', { events: rows });
    });
});

// ===== DODAWANIE =====
app.post('/add', async (req, res) => {
    const { data, rodzaj, przedmiot } = req.body;
    const channelId = getChannelByType(rodzaj);

    try {
        const channel = await client.channels.fetch(channelId);

        const msg = await channel.send(
            `📚 **${rodzaj.toUpperCase()}**\nPrzedmiot: ${przedmiot}\nData: ${data}`
        );

        db.run(
            `INSERT INTO events 
            (data, rodzaj, przedmiot, discord_message_id, channel_id, reminded) 
            VALUES (?, ?, ?, ?, ?, 0)`,
            [data, rodzaj, przedmiot, msg.id, channelId]
        );

    } catch (e) {
        console.log("Błąd wysyłania:", e);
    }

    res.redirect('/');
});

// ===== USUWANIE =====
app.post('/delete/:id', async (req, res) => {
    const id = req.params.id;

    db.get("SELECT * FROM events WHERE id = ?", [id], async (err, row) => {
        if (!row) return res.redirect('/');

        try {
            const channel = await client.channels.fetch(row.channel_id);
            const msg = await channel.messages.fetch(row.discord_message_id);
            await msg.delete();
        } catch (e) {
            console.log("Nie znaleziono wiadomości");
        }

        db.run("DELETE FROM events WHERE id = ?", [id]);
        res.redirect('/');
    });
});

// ===== START =====
client.once('ready', () => {
    console.log(`Bot działa jako ${client.user.tag}`);
});

client.login(TOKEN);

app.listen(process.env.PORT || 3000, () =>
    console.log("Serwer działa")
);