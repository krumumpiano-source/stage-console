# Audio Gain Structure — มาตรฐานเดียวสำหรับ DATA SONG / Percussion / Click

อัปเดต 17 ธ.ค. 2026 · ใช้กับ Stage Console v1.2.14

## 1. หลักการ (กติกาเดียวของทั้งระบบ)

> **เพดานคือความจริง ไม่ใช่ loudness** — ทุกบัสต้องออกแบบจากระดับ peak ที่จุด `master out`
> แล้วใช้ LUFS เป็นตัวคุมความสม่ำเสมอ *ภายใน* งบที่เพดานอนุญาต

เหตุผล: master มี soft ceiling เริ่มอัดที่ **-4.5 dBFS** (asymptote -2.5, `js/app.js:3898`)
ไฟล์ที่ peak เกินค่านี้จะถูกบีบทุก transient โดยผู้ใช้ไม่รู้ตัว = เสียง "สกปรก" ที่ได้ยิน

## 2. ตัวเลขสเปก (ล็อก)

| องค์ประกอบ | เป้า | วัดด้วย | หมายเหตุ |
|---|---|---|---|
| **เพลง (DATA music)** | **-20.0 LUFS**, true peak **≤ -6.0 dBTP** | ebur128 บนไฟล์ mp3 ที่ encode แล้ว | crest สูงสุดที่ยอม ~14 dB |
| **คลิก (DATA click)** | **-6.0 dBFS** sample peak | astats | ตรงกับ `METRO_CLICK_TRIM` -5.0 dB + kit trim |
| **Percussion hit (PA)** | peak -7 … -11 dBFS | sample × `hitGain` × bus trim | bus -3.5 dB คงเดิม |
| **MPC pad ฝั่ง PA** | peak -6.0 dBFS | pad level 1.0 × `SFX_PA_TRIM_DB` (-3.5) | ✅ v1.2.15 |
| **MPC pad ฝั่งคลิก** | -4.0 dB | `SFX_CLICK_TRIM_DB` | ไม่แตะ |
| **เมโทรนอม / นับ 1-2-3-4** | -6.0 dBFS accent ทุกคิต (-5.0 + kit trim) | `METRO_CLICK_TRIM` | ✅ realign 6/7/8 |

**งบ peak ที่ master:** เพลง -6.0 + percussion -7.4 → worst-case sum ≈ **-4.3 dBFS** (ใต้ knee -4.5 พอดี)

## 3. เกนสเตจปัจจุบัน

```
DATA L → dataGainL(1.0) ─┐
perc   → hitGain(vel) × busTrim(-3.5) × percGainL(1.0) ─┤→ limiterL → masterOut → postEQ → ceiling → softClip → out
sfx PA → level × SFX_PA_TRIM(-3.5) × sfxGain(1.0) ──────┤
sfx clk→ level × SFX_CLICK_TRIM(-4.0) × sfxIemGain(1.0) ─→ limiterR → ... (ช่อง R แยกอิสระ)
click  → metroVol × METRO_CLICK_TRIM(-5.0) × kitTrim ──→ clickGainR → ...
```

จุดที่ต้องระวัง:

- `percPreviewGainL/R` ต่อตรงเข้า `limiterL` **ข้าม bus trim -3.5 dB** → audition ดังกว่ากรู๊ฟจริง 3.5 dB
- count 1-2-3-4 ใช้ `voiceCountVol` × `clickGain` แต่ **ไม่ผ่าน `METRO_KIT_TRIM_DB`** → คงที่ -6.5 dBFS ขณะที่คิต 6 อยู่ที่ -9.4
- `dataGainL/R` ถูกบันทึกเป็นรายเพลง → เปลี่ยนไฟล์ทั้งคลังแล้วต้องรีเซ็ตค่าเก่าเป็น 1.0

## 4. ขั้นตอนผลิต

1. วัดและสร้างแผน: `python tools/normalize-data-v2.py --plan tools/data-plan.csv --src "I:/Sound Data เก่า" --dst "D:/DATA SONG 2027/_v2" --report dryrun.csv`
2. ทดลอง 6-8 เพลง ฟังก่อน (`--execute --only "ชื่อเพลง"`)
3. รันทั้งคลัง (`--execute --workers 8`) — เขียนลง `_v2` ไม่แตะไฟล์เดิม
4. ตรวจรับด้วยสคริปต์อิสระ + ฟังที่ระดับงาน
5. ค่อยสลับไฟล์ (move ของเดิมไป `_old_gemini` แล้ว move ของใหม่ขึ้น)

## 5. Gate ตรวจรับ

1. `|LUFS + 20| ≤ 0.5` ยกเว้นไฟล์ crest สูงเกิน (flag `LUFS_LIMITED`)
2. `true peak ≤ -6.0 dBTP` **วัดบนไฟล์ที่ encode แล้ว** (MP3 overshoot 0.3–1.5 dB)
3. คลิก `-6.0 ± 0.2 dBFS`
4. จำลอง soft ceiling: sample ที่เกิน -4.5 dBFS ต้อง **0%**
5. ฟังจริง ≥ 3 เพลงที่ระดับเสียงแสดง เทียบ reference
6. `normalize_report_v2.csv` ครบทุกไฟล์ ไฟล์ที่ fail ต้องมีเหตุผล

## 6. งานฝั่งแอพ

**แก้แล้วใน v1.2.15** (ทั้ง 3 ข้อ):

| # | รายการ | ค่า | สถานะ |
|---|---|---|---|
| 1 | `SFX_PA_TRIM_DB` | -1.5 → **-3.5 dB** | ✅ |
| 2 | `PERC_BUS_TRIM` ค่าเดียวใช้ทั้งบัสและ preview | **-3.5 dB** (เดิม preview = 1.0) | ✅ |
| 3 | count 1-2-3-4 คูณ `METRO_KIT_TRIM_DB` | ผ่าน `getMetroKitTrim()` | ✅ |
| 4 | (ทางเลือก) knee soft ceiling → -2.0 / 0 dB | ยังไม่แก้ — คลังใหม่ peak -7.3 จึงไม่จำเป็น | — |

หลังแก้: pad PA 100% = peak **-6.0** เท่ากับเพลง · preview = กรู๊ฟ · นับ 1-2-3-4 ตามคิต
worst-case sum ที่ master ≈ **-4.4 dBFS** (knee -4.5) → soft ceiling ไม่ทำงานในเส้นทางปกติ

## 7. Rollback

- ของเดิม (Gemini) อยู่ที่ `D:\DATA SONG 2027\_old_gemini\` พร้อม `normalize_report.csv` และสคริปต์เก่า
- ต้นฉบับอยู่ที่ `I:\Sound Data เก่า` — **ห้ามลบ / ห้ามให้สคริปต์ใด `unlink()` ไฟล์ในโฟลเดอร์นี้**
