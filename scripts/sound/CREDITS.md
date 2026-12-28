# ที่มาของเสียง

เสียงทั้งหมดใน `packages/shared/sound/` ทำจากเสียงบันทึกจริงที่เป็นสาธารณสมบัติ (CC0) ใช้และแจกจ่ายได้โดยไม่ต้องขออนุญาตหรือให้เครดิต เราใส่ไว้เพื่อขอบคุณและให้ตามกลับไปหาต้นฉบับได้ ทำนองเพลงทั้งสามเพลงแต่งขึ้นใหม่ใน `music.py`

| ชุดเสียง | ผู้ทำ | ใช้ทำ |
| --- | --- | --- |
| [Casino Audio](https://kenney.nl/assets/casino-audio), [Interface Sounds](https://kenney.nl/assets/interface-sounds), [RPG Audio](https://kenney.nl/assets/rpg-audio) | Kenney | ลูกเต๋า ชิป การ์ด ปุ่ม |
| [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | rubberduck | กระแทก วูบ |
| [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) | rubberduck | ก่อสร้าง ค้อนประมูล กรงคุก |
| [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | rubberduck | พลุ |
| [80 CC0 RPG SFX](https://opengameart.org/content/80-cc0-rpg-sfx) | rubberduck | เหรียญ |
| [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) | Versilian Studios | เครื่องดนตรีทุกชิ้นในเพลงและแตร |

## ทำเสียงใหม่

ต้องมี Python 3 (`numpy`, `scipy`) และ `ffmpeg`

```bash
python scripts/sound/fetch.py          # ดาวน์โหลดต้นฉบับ ราว 380 MB เก็บนอก repo
python scripts/sound/bake.py           # ทำใหม่ทั้งหมด ราวครึ่งนาที
python scripts/sound/bake.py roll buy  # ทำเฉพาะบางเสียง
```

เก็บต้นฉบับไว้ที่อื่นได้ด้วยตัวแปร `SOUND_SRC`
