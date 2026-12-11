import type { InterfaceLanguage } from "../models/profile";
import type { WidenLiteral } from "./catalog-types";
import { resolveCopyLanguage } from "./runtime";

// "Baby this week" copy: per-week fetal size + development education on
// the pregnancy dashboard. STRICT tone rules (SECURITY.md medical-safety
// invariant, mirroring pregnancy-copy.ts / red-flag-copy.ts): education only,
// generic and warm register -- "around this week, many babies...", "commonly
// described as..." framing; approximate sizes only (a conventional
// fruit/object comparison plus an approximate length and/or weight where
// customary, metric only); NEVER percentiles, growth-standard curves, or
// anything personalized against the owner's own logged data; no diagnoses; no
// exclamation marks.
//
// This card is about the BABY only -- organs, senses, movement, position,
// growth -- and deliberately does NOT restate the screening-window/checkpoint
// facts that already live in pregnancy-copy.ts's `milestones` catalog (NIPT,
// NT scan, anatomy scan, GDM screen, anti-D, Tdap, GBS, kick-counts-start,
// birth-prep) or any red-flag-copy.ts content (heavy bleeding, preeclampsia
// signs, severe vomiting, reduced movements, waters early, fever). A week's
// development line may share a broad time window with a milestone (e.g. week
// 28 = start of trimester III here AND the anti-D/kick-counts milestone
// window) without ever repeating that milestone's own fact.
//
// Size figures are deliberately approximate and rounded (never claimed as
// precise measurements) -- the well-known "banana at week 20" style jump in
// length around weeks 19-20 reflects the customary switch from an early
// crown-rump figure to a fuller head-to-heel figure once the fetus uncurls;
// this is the standard, widely recognized way this content is presented, not
// a data error.
//
// en + ru are primary, authored and tone-checked directly; de/fr/es/it/da/ms are
// best-effort translations pending a native-speaker review before public
// launch -- same status as every other pregnancy-mode catalog.

export type BabyWeekNumber =
  | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19
  | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34
  | 35 | 36 | 37 | 38 | 39 | 40 | 41;

type BabyWeekEntry = { size: string; development: string };
type BabyWeekEntriesCopy = Record<BabyWeekNumber, BabyWeekEntry>;

const babyWeekCopyEn = {
  title: "Baby this week",
  multiplesNote:
    "With twins or more, sizes and timing vary — your scans tell the real story.",
  // Weeks 0-3 (before the per-week catalog starts at week 4): one shared
  // gentle entry using the SAME {size, development} shape as every other
  // week, rather than a dedicated one-line shape -- so the view-data builder
  // and the rendered card never special-case a different layout this early.

  veryEarly: {
    size: "This early, there is not yet a size to compare — many pregnancies are just being confirmed around now.",
    development:
      "The earliest days after conception are commonly when implantation and the first cell divisions take place, before many people know they are pregnant.",
  },
  weeks: {
    4: {
      size: "Commonly described as about the size of a poppy seed, roughly 2 mm.",
      development:
        "Implantation is commonly completing around now, and the very first structures that will become the brain and spinal cord are just beginning to form.",
    },
    5: {
      size: "Commonly described as about the size of a sesame seed, roughly 3 mm.",
      development:
        "The neural tube is commonly closing around this time, and the earliest version of the heart is starting to take shape.",
    },
    6: {
      size: "Around the size of a lentil, roughly 5 mm.",
      development:
        "Heartbeat activity is commonly detectable from around this week, and tiny buds that will become arms and legs are starting to appear.",
    },
    7: {
      size: "Commonly described as about the size of a blueberry, roughly 1 cm.",
      development:
        "The beginnings of hands and feet are commonly forming, and the face is starting to develop recognizable features.",
    },
    8: {
      size: "Around the size of a raspberry — roughly 1.6 cm and 1 gram.",
      development:
        "Fingers and toes are commonly forming, though still webbed, and all the major organs have begun developing.",
    },
    9: {
      size: "Commonly described as about the size of a grape — roughly 2.3 cm and 2 grams.",
      development:
        "The developing baby is commonly starting to look more distinctly human, with elbows and knees now visible.",
    },
    10: {
      size: "Around the size of a strawberry — roughly 3 cm and 4 grams.",
      development:
        "Vital organs are commonly mostly in place and continuing to mature, and tiny fingernails are commonly starting to form.",
    },
    11: {
      size: "Commonly described as about the size of a lime — roughly 4 cm and 7 grams.",
      development:
        "The baby can commonly be seen moving on an ultrasound around now, although these movements usually cannot be felt yet.",
    },
    12: {
      size: "Around the size of a plum — roughly 5.5 cm and 14 grams.",
      development:
        "Reflexes are commonly developing, and the digestive system is starting to practice the muscle movements it will use after birth.",
    },
    13: {
      size: "Commonly described as about the size of a peach — roughly 7 cm and 23 grams.",
      development:
        "The move from embryo to fetus is commonly complete by now, and the vocal cords are starting to form.",
    },
    14: {
      size: "Around the size of a lemon — roughly 8.5 cm and 43 grams.",
      development:
        "Facial muscles are commonly developed enough for expressions like squinting and frowning.",
    },
    15: {
      size: "Commonly described as about the size of an apple — roughly 10 cm and 70 grams.",
      development:
        "The skeleton is commonly hardening from soft cartilage into bone, and the sense of hearing is starting to develop.",
    },
    16: {
      size: "Around the size of an avocado — roughly 12 cm and 100 grams.",
      development:
        "The circulatory system is commonly functioning well, and the legs are noticeably more developed.",
    },
    17: {
      size: "Commonly described as about the size of an onion — roughly 13 cm and 140 grams.",
      development:
        "The umbilical cord is commonly thickening and strengthening, and the baby is starting to lay down a small amount of body fat.",
    },
    18: {
      size: "Around the size of a bell pepper — roughly 14 cm and 190 grams.",
      development:
        "The ears are commonly reaching their final position, and the baby may start responding to sounds from outside the body.",
    },
    19: {
      size: "Commonly described as about the size of a mango — roughly 15 cm and 240 grams.",
      development:
        "A protective waxy coating called vernix commonly begins covering the skin around now, and the senses of taste and smell continue developing.",
    },
    20: {
      size: "Around the size of a banana — roughly 25 cm and 300 grams.",
      development:
        "Many people begin feeling movements — often described as fluttering — for the first time from around now, though timing varies quite a bit from one pregnancy to another.",
    },
    21: {
      size: "Commonly described as about the size of a grapefruit — roughly 26.5 cm and 360 grams.",
      development:
        "Movements are commonly becoming easier to notice as muscles strengthen, and the digestive system continues maturing.",
    },
    22: {
      size: "Around the size of a carrot — roughly 28 cm and 430 grams.",
      development:
        "The senses continue sharpening, and eyebrows and eyelids are commonly fully formed.",
    },
    23: {
      size: "Commonly described as about the size of an ear of corn — roughly 29 cm and 500 grams.",
      development:
        "Blood vessels in the lungs are commonly developing to prepare for breathing after birth, and hearing continues to mature.",
    },
    24: {
      size: "Around the size of a cantaloupe — roughly 30 cm and 600 grams.",
      development:
        "The lungs continue developing their branching airway structure, and the skin is commonly becoming a little less translucent.",
    },
    25: {
      size: "Commonly described as about the size of a cauliflower — roughly 34 cm and 660 grams.",
      development:
        "The baby commonly responds to familiar sounds and touch, and the nervous system continues maturing.",
    },
    26: {
      size: "Around the size of a papaya — roughly 35 cm and 760 grams.",
      development:
        "The eyes commonly begin to open around this time, and the lungs are starting to produce surfactant, a substance that helps them expand after birth.",
    },
    27: {
      size: "Commonly described as about the size of a cabbage — roughly 36.5 cm and 875 grams.",
      development:
        "The baby commonly opens and closes the eyes, and sleep-wake cycles are becoming more noticeable.",
    },
    28: {
      size: "Around the size of an eggplant — roughly 37.5 cm and about 1 kg.",
      development:
        "This is commonly considered the start of the third trimester, and the brain's surface is starting to develop its characteristic folds.",
    },
    29: {
      size: "Commonly described as about the size of a coconut — roughly 38.5 cm and about 1.15 kg.",
      development:
        "Muscles and lungs continue maturing, and the baby is commonly gaining weight steadily from around now.",
    },
    30: {
      size: "Around the size of a butternut squash — roughly 40 cm and about 1.3 kg.",
      development:
        "The baby can commonly open and close the eyes at will, and white blood cells are starting to develop for immune protection.",
    },
    31: {
      size: "Commonly described as about the size of a small pineapple — roughly 41 cm and about 1.5 kg.",
      development:
        "The baby commonly practices breathing motions using amniotic fluid, and reflexes continue sharpening.",
    },
    32: {
      size: "Around the size of a napa cabbage — roughly 42 cm and about 1.7 kg.",
      development:
        "Toenails are commonly fully formed, and the baby is often beginning to settle into a head-down or other position ahead of birth, though this can still change.",
    },
    33: {
      size: "Commonly described as about the size of a pineapple — roughly 44 cm and about 1.9 kg.",
      development:
        "The bones continue hardening, except for the skull, which commonly stays soft and flexible to help ease the passage through the birth canal.",
    },
    34: {
      size: "Around the size of a large melon — roughly 45 cm and about 2.1 kg.",
      development:
        "The central nervous system and lungs continue maturing, and a protective layer of fat is commonly building up steadily under the skin.",
    },
    35: {
      size: "Commonly described as about the size of a mini watermelon — roughly 46 cm and about 2.4 kg.",
      development:
        "There is commonly less room to move as space becomes tighter, though regular movement patterns are still commonly felt.",
    },
    36: {
      size: "Around the size of a honeydew melon — roughly 47 cm and about 2.6 kg.",
      development:
        "The baby is commonly considered early term soon, and the protective vernix coating commonly begins to thin.",
    },
    37: {
      size: "Commonly described as about the size of a head of romaine lettuce — roughly 48.5 cm and about 2.9 kg.",
      development:
        "This is commonly considered early term from here (full term from 39 weeks), and skills like sucking and swallowing continue being fine-tuned.",
    },
    38: {
      size: "Around the size of a small watermelon — roughly 50 cm and about 3.1 kg.",
      development:
        "The lungs and brain continue their final maturing, and the baby commonly continues settling into position for birth.",
    },
    39: {
      size: "Commonly described as about the size of a large cabbage — roughly 50.5 cm and about 3.3 kg.",
      development:
        "The baby is commonly considered fully developed by now, with organs ready to work on their own after birth.",
    },
    40: {
      size: "Around the size of a small pumpkin — roughly 51 cm and about 3.5 kg.",
      development:
        "This is the estimated due date, though many babies arrive before or after it, and final touches like fat layers and reflexes continue rounding out.",
    },
    41: {
      size: "About the same as last week, a small pumpkin — roughly 51.5 cm and about 3.6 kg.",
      development:
        "Development is commonly complete by now, with growth continuing at a slower, steadier pace than earlier in the third trimester.",
    },
  } satisfies BabyWeekEntriesCopy,
} as const;

type BabyWeekCopy = WidenLiteral<typeof babyWeekCopyEn>;

const babyWeekCopyRu: BabyWeekCopy = {
  title: "Малыш на этой неделе",
  multiplesNote:
    "При двойне или большем числе малышей размеры и сроки могут отличаться — точную картину покажут Ваши УЗИ.",
  veryEarly: {
    size: "На этом сроке сравнивать пока не с чем — многие беременности как раз сейчас подтверждаются.",
    development:
      "В первые дни после зачатия обычно происходит имплантация и первые деления клеток, ещё до того, как многие узнают о беременности.",
  },
  weeks: {
    4: {
      size: "Обычно сравнивают с маковым зёрнышком — примерно 2 мм.",
      development:
        "Имплантация обычно завершается примерно в это время, и только начинают формироваться самые первые структуры будущих головного и спинного мозга.",
    },
    5: {
      size: "Обычно сравнивают с кунжутным зёрнышком — примерно 3 мм.",
      development:
        "Примерно сейчас обычно закрывается нервная трубка, и начинает формироваться самая ранняя версия сердца.",
    },
    6: {
      size: "Размером примерно с чечевицу — около 5 мм.",
      development:
        "Сердечная активность обычно уже определяется начиная примерно с этой недели, а на месте будущих рук и ног появляются крошечные зачатки.",
    },
    7: {
      size: "Обычно сравнивают с черникой — примерно 1 см.",
      development:
        "Обычно формируются зачатки кистей и стоп, а личико начинает приобретать узнаваемые черты.",
    },
    8: {
      size: "Размером примерно с малину — около 1,6 см и 1 грамма.",
      development:
        "Пальцы на руках и ногах обычно формируются, хотя пока соединены перепонками, и уже заложены все основные органы.",
    },
    9: {
      size: "Обычно сравнивают с виноградиной — примерно 2,3 см и 2 грамма.",
      development:
        "Малыш обычно начинает выглядеть более узнаваемо, с уже различимыми локтями и коленями.",
    },
    10: {
      size: "Размером примерно с клубнику — около 3 см и 4 граммов.",
      development:
        "Жизненно важные органы обычно в основном уже сформированы и продолжают развиваться, начинают формироваться крошечные ноготки.",
    },
    11: {
      size: "Обычно сравнивают с лаймом — примерно 4 см и 7 граммов.",
      development:
        "Примерно с этого срока малыша иногда уже видно двигающимся на УЗИ, хотя сами движения пока обычно не ощущаются.",
    },
    12: {
      size: "Размером примерно со сливу — около 5,5 см и 14 граммов.",
      development:
        "Развиваются рефлексы, а пищеварительная система начинает «тренировать» движения мышц, которые понадобятся после рождения.",
    },
    13: {
      size: "Обычно сравнивают с персиком — примерно 7 см и 23 грамма.",
      development:
        "Переход от эмбриона к плоду обычно завершён, и начинают формироваться голосовые связки.",
    },
    14: {
      size: "Размером примерно с лимон — около 8,5 см и 43 грамма.",
      development:
        "Мышцы лица обычно уже достаточно развиты для мимики — например, малыш может щуриться или хмуриться.",
    },
    15: {
      size: "Обычно сравнивают с яблоком — примерно 10 см и 70 граммов.",
      development:
        "Скелет постепенно твердеет, превращаясь из хряща в кость, и начинает развиваться слух.",
    },
    16: {
      size: "Размером примерно с авокадо — около 12 см и 100 граммов.",
      development:
        "Кровеносная система обычно уже неплохо работает, а ножки заметно более развиты.",
    },
    17: {
      size: "Обычно сравнивают с луковицей — примерно 13 см и 140 граммов.",
      development:
        "Пуповина обычно утолщается и укрепляется, и малыш начинает откладывать небольшое количество жировой ткани.",
    },
    18: {
      size: "Размером примерно с болгарский перец — около 14 см и 190 граммов.",
      development:
        "Ушки обычно занимают своё окончательное положение, и малыш может начать реагировать на звуки снаружи.",
    },
    19: {
      size: "Обычно сравнивают с манго — примерно 15 см и 240 граммов.",
      development:
        "Примерно в это время кожу обычно начинает покрывать защитная смазка — верникс, а вкус и обоняние продолжают развиваться.",
    },
    20: {
      size: "Размером примерно с банан — около 25 см и 300 граммов.",
      development:
        "Многие впервые начинают ощущать шевеления — часто их описывают как лёгкое трепетание — примерно с этого срока, хотя сроки сильно различаются от беременности к беременности.",
    },
    21: {
      size: "Обычно сравнивают с грейпфрутом — примерно 26,5 см и 360 граммов.",
      development:
        "Шевеления обычно становится легче замечать по мере укрепления мышц, а пищеварительная система продолжает созревать.",
    },
    22: {
      size: "Размером примерно с морковь — около 28 см и 430 граммов.",
      development:
        "Органы чувств продолжают развиваться тоньше, а брови и веки уже обычно полностью сформированы.",
    },
    23: {
      size: "Обычно сравнивают с початком кукурузы — примерно 29 см и 500 граммов.",
      development:
        "В лёгких обычно развиваются кровеносные сосуды, готовя их к дыханию после рождения, а слух продолжает созревать.",
    },
    24: {
      size: "Размером примерно с небольшую дыню — около 30 см и 600 граммов.",
      development:
        "Лёгкие продолжают формировать разветвлённую структуру дыхательных путей, а кожа обычно становится чуть менее прозрачной.",
    },
    25: {
      size: "Обычно сравнивают с цветной капустой — примерно 34 см и 660 граммов.",
      development:
        "Малыш обычно реагирует на знакомые звуки и прикосновения, а нервная система продолжает созревать.",
    },
    26: {
      size: "Размером примерно с папайю — около 35 см и 760 граммов.",
      development:
        "Примерно в это время обычно начинают открываться глазки, а в лёгких начинает вырабатываться сурфактант — вещество, которое помогает им расправляться после рождения.",
    },
    27: {
      size: "Обычно сравнивают с кочаном капусты — примерно 36,5 см и 875 граммов.",
      development:
        "Малыш обычно открывает и закрывает глазки, а циклы сна и бодрствования становятся более заметными.",
    },
    28: {
      size: "Размером примерно с баклажан — около 37,5 см и около 1 кг.",
      development:
        "Это обычно считается началом третьего триместра, и на поверхности мозга начинают появляться характерные извилины.",
    },
    29: {
      size: "Обычно сравнивают с кокосом — примерно 38,5 см и около 1,15 кг.",
      development:
        "Мышцы и лёгкие продолжают созревать, и примерно с этого срока малыш обычно стабильно набирает вес.",
    },
    30: {
      size: "Размером примерно с мускатную тыкву — около 40 см и около 1,3 кг.",
      development:
        "Малыш обычно уже может открывать и закрывать глаза по своему «желанию», а для иммунной защиты начинают развиваться белые кровяные тельца.",
    },
    31: {
      size: "Обычно сравнивают с небольшим ананасом — примерно 41 см и около 1,5 кг.",
      development:
        "Малыш обычно тренирует дыхательные движения с помощью околоплодных вод, а рефлексы продолжают становиться увереннее.",
    },
    32: {
      size: "Размером примерно с кочан пекинской капусты — около 42 см и около 1,7 кг.",
      development:
        "Ноготки на ногах обычно уже полностью сформированы, и малыш нередко начинает занимать головное или другое положение перед родами, хотя оно ещё может измениться.",
    },
    33: {
      size: "Обычно сравнивают с ананасом — примерно 44 см и около 1,9 кг.",
      development:
        "Кости продолжают твердеть, кроме костей черепа, которые обычно остаются мягкими и подвижными — это помогает при прохождении по родовым путям.",
    },
    34: {
      size: "Размером примерно с крупную дыню — около 45 см и около 2,1 кг.",
      development:
        "Центральная нервная система и лёгкие продолжают созревать, а под кожей обычно постепенно накапливается защитный слой жира.",
    },
    35: {
      size: "Обычно сравнивают с миниатюрным арбузом — примерно 46 см и около 2,4 кг.",
      development:
        "Свободного места для движений обычно становится меньше, хотя привычные шевеления, как правило, по-прежнему хорошо ощущаются.",
    },
    36: {
      size: "Размером примерно с медовую дыню — около 47 см и около 2,6 кг.",
      development:
        "Малыша уже скоро можно будет считать доношенным «ранним сроком», а защитная смазка-верникс обычно начинает истончаться.",
    },
    37: {
      size: "Обычно сравнивают с кочаном салата ромен — примерно 48,5 см и около 2,9 кг.",
      development:
        "С этого срока беременность обычно считается ранней доношенной (полностью доношенной — с 39 недель), и такие навыки, как сосание и глотание, продолжают «оттачиваться».",
    },
    38: {
      size: "Размером примерно с небольшой арбуз — около 50 см и около 3,1 кг.",
      development:
        "Лёгкие и мозг проходят финальные этапы созревания, а малыш обычно продолжает занимать положение перед родами.",
    },
    39: {
      size: "Обычно сравнивают с крупным кочаном капусты — примерно 50,5 см и около 3,3 кг.",
      development:
        "К этому сроку малыша обычно можно считать полностью сформировавшимся, а органы — готовыми работать самостоятельно после рождения.",
    },
    40: {
      size: "Размером примерно с небольшую тыкву — около 51 см и около 3,5 кг.",
      development:
        "Это предполагаемая дата родов, хотя многие малыши появляются на свет раньше или позже неё, а последние штрихи вроде жировой прослойки и рефлексов продолжают «дорабатываться».",
    },
    41: {
      size: "Похоже на прошлую неделю — всё та же небольшая тыква, примерно 51,5 см и около 3,6 кг.",
      development:
        "К этому сроку развитие обычно уже завершено, и рост продолжается более медленно и равномерно, чем раньше в третьем триместре.",
    },
  },
};

const babyWeekCopyDe: BabyWeekCopy = {
  title: "Das Baby diese Woche",
  multiplesNote:
    "Bei Zwillingen oder mehr variieren Größe und Zeitpunkt — Ihre Ultraschalluntersuchungen zeigen den genauen Verlauf.",
  veryEarly: {
    size: "So früh gibt es noch keine Größe zum Vergleichen — viele Schwangerschaften werden gerade erst jetzt bestätigt.",
    development:
      "In den ersten Tagen nach der Befruchtung finden üblicherweise die Einnistung und die ersten Zellteilungen statt, noch bevor viele von der Schwangerschaft wissen.",
  },
  weeks: {
    4: {
      size: "Meist beschrieben als etwa so groß wie ein Mohnsamen — ungefähr 2 mm.",
      development:
        "Die Einnistung ist um diese Zeit meist abgeschlossen, und die ersten Strukturen von Gehirn und Rückenmark beginnen sich gerade erst zu bilden.",
    },
    5: {
      size: "Etwa so groß wie ein Sesamkorn — ungefähr 3 mm.",
      development:
        "Das Neuralrohr schließt sich üblicherweise um diese Zeit, und die früheste Form des Herzens beginnt sich zu bilden.",
    },
    6: {
      size: "Etwa so groß wie eine Linse — ungefähr 5 mm.",
      development:
        "Ab etwa dieser Woche ist häufig schon eine Herzaktivität feststellbar, und winzige Knospen für Arme und Beine erscheinen.",
    },
    7: {
      size: "Meist beschrieben als etwa so groß wie eine Heidelbeere — ungefähr 1 cm.",
      development:
        "Die Anlagen von Händen und Füßen bilden sich meist aus, und das Gesicht beginnt, erkennbare Züge zu entwickeln.",
    },
    8: {
      size: "Etwa so groß wie eine Himbeere — ungefähr 1,6 cm und 1 Gramm.",
      development:
        "Finger und Zehen bilden sich meist aus, sind aber noch von Haut verbunden, und alle wichtigen Organe haben sich bereits angelegt.",
    },
    9: {
      size: "Meist beschrieben als etwa so groß wie eine Weintraube — ungefähr 2,3 cm und 2 Gramm.",
      development:
        "Das Baby beginnt meist, deutlich menschlicher auszusehen, mit inzwischen erkennbaren Ellbogen und Knien.",
    },
    10: {
      size: "Etwa so groß wie eine Erdbeere — ungefähr 3 cm und 4 Gramm.",
      development:
        "Die lebenswichtigen Organe sind meist größtenteils angelegt und entwickeln sich weiter, winzige Fingernägel beginnen sich zu bilden.",
    },
    11: {
      size: "Meist beschrieben als etwa so groß wie eine Limette — ungefähr 4 cm und 7 Gramm.",
      development:
        "Ab etwa jetzt lässt sich das Baby im Ultraschall häufig schon in Bewegung sehen, auch wenn diese Bewegungen meist noch nicht spürbar sind.",
    },
    12: {
      size: "Etwa so groß wie eine Pflaume — ungefähr 5,5 cm und 14 Gramm.",
      development:
        "Reflexe entwickeln sich, und der Verdauungstrakt beginnt, die Muskelbewegungen zu üben, die nach der Geburt gebraucht werden.",
    },
    13: {
      size: "Meist beschrieben als etwa so groß wie ein Pfirsich — ungefähr 7 cm und 23 Gramm.",
      development:
        "Der Übergang vom Embryo zum Fötus ist meist abgeschlossen, und die Stimmbänder beginnen sich zu bilden.",
    },
    14: {
      size: "Etwa so groß wie eine Zitrone — ungefähr 8,5 cm und 43 Gramm.",
      development:
        "Die Gesichtsmuskeln sind meist so weit entwickelt, dass Mimik wie Blinzeln oder Stirnrunzeln möglich ist.",
    },
    15: {
      size: "Meist beschrieben als etwa so groß wie ein Apfel — ungefähr 10 cm und 70 Gramm.",
      development:
        "Das Skelett verhärtet sich nach und nach von Knorpel zu Knochen, und der Hörsinn beginnt sich zu entwickeln.",
    },
    16: {
      size: "Etwa so groß wie eine Avocado — ungefähr 12 cm und 100 Gramm.",
      development:
        "Der Kreislauf funktioniert meist schon recht gut, und die Beine sind deutlich weiter entwickelt.",
    },
    17: {
      size: "Meist beschrieben als etwa so groß wie eine Zwiebel — ungefähr 13 cm und 140 Gramm.",
      development:
        "Die Nabelschnur wird meist dicker und stabiler, und das Baby beginnt, etwas Körperfett anzulegen.",
    },
    18: {
      size: "Etwa so groß wie eine Paprika — ungefähr 14 cm und 190 Gramm.",
      development:
        "Die Ohren erreichen meist ihre endgültige Position, und das Baby reagiert möglicherweise erstmals auf Geräusche von außen.",
    },
    19: {
      size: "Meist beschrieben als etwa so groß wie eine Mango — ungefähr 15 cm und 240 Gramm.",
      development:
        "Um diese Zeit bildet sich auf der Haut meist eine schützende, wachsartige Schicht namens Vernix, und Geschmacks- und Geruchssinn entwickeln sich weiter.",
    },
    20: {
      size: "Etwa so groß wie eine Banane — ungefähr 25 cm und 300 Gramm.",
      development:
        "Viele spüren ab etwa jetzt zum ersten Mal Bewegungen — oft als leichtes Flattern beschrieben —, wobei der Zeitpunkt von Schwangerschaft zu Schwangerschaft sehr unterschiedlich ist.",
    },
    21: {
      size: "Meist beschrieben als etwa so groß wie eine Grapefruit — ungefähr 26,5 cm und 360 Gramm.",
      development:
        "Bewegungen werden meist leichter spürbar, da die Muskeln kräftiger werden, und der Verdauungstrakt reift weiter.",
    },
    22: {
      size: "Etwa so groß wie eine Karotte — ungefähr 28 cm und 430 Gramm.",
      development:
        "Die Sinne werden weiter feiner, und Augenbrauen sowie Augenlider sind meist vollständig ausgebildet.",
    },
    23: {
      size: "Meist beschrieben als etwa so groß wie ein Maiskolben — ungefähr 29 cm und 500 Gramm.",
      development:
        "In der Lunge bilden sich meist Blutgefäße, die sie auf die Atmung nach der Geburt vorbereiten, und das Gehör reift weiter.",
    },
    24: {
      size: "Etwa so groß wie eine Cantaloupe-Melone — ungefähr 30 cm und 600 Gramm.",
      development:
        "Die Lunge entwickelt weiter ihre verzweigte Struktur der Atemwege, und die Haut wird meist etwas weniger durchscheinend.",
    },
    25: {
      size: "Meist beschrieben als etwa so groß wie ein Blumenkohl — ungefähr 34 cm und 660 Gramm.",
      development:
        "Das Baby reagiert meist auf vertraute Geräusche und Berührungen, und das Nervensystem reift weiter.",
    },
    26: {
      size: "Etwa so groß wie eine Papaya — ungefähr 35 cm und 760 Gramm.",
      development:
        "Die Augen beginnen sich um diese Zeit meist zu öffnen, und die Lunge beginnt, Surfactant zu bilden — eine Substanz, die ihr nach der Geburt beim Entfalten hilft.",
    },
    27: {
      size: "Meist beschrieben als etwa so groß wie ein Kohlkopf — ungefähr 36,5 cm und 875 Gramm.",
      development:
        "Das Baby öffnet und schließt meist die Augen, und Schlaf-Wach-Rhythmen werden deutlicher erkennbar.",
    },
    28: {
      size: "Etwa so groß wie eine Aubergine — ungefähr 37,5 cm und etwa 1 kg.",
      development:
        "Dies gilt meist als Beginn des dritten Trimesters, und die Hirnoberfläche beginnt, ihre charakteristischen Furchen auszubilden.",
    },
    29: {
      size: "Meist beschrieben als etwa so groß wie eine Kokosnuss — ungefähr 38,5 cm und etwa 1,15 kg.",
      development:
        "Muskeln und Lunge reifen weiter, und das Baby nimmt ab etwa jetzt meist stetig an Gewicht zu.",
    },
    30: {
      size: "Etwa so groß wie ein Butternusskürbis — ungefähr 40 cm und etwa 1,3 kg.",
      development:
        "Das Baby kann die Augen meist willentlich öffnen und schließen, und weiße Blutkörperchen beginnen sich für die Immunabwehr zu entwickeln.",
    },
    31: {
      size: "Meist beschrieben als etwa so groß wie eine kleine Ananas — ungefähr 41 cm und etwa 1,5 kg.",
      development:
        "Das Baby übt meist Atembewegungen mithilfe des Fruchtwassers, und die Reflexe werden weiter sicherer.",
    },
    32: {
      size: "Etwa so groß wie ein Chinakohl — ungefähr 42 cm und etwa 1,7 kg.",
      development:
        "Die Fußnägel sind meist vollständig ausgebildet, und das Baby beginnt häufig, sich vor der Geburt in eine Kopf-unten- oder andere Lage einzupendeln, auch wenn sich das noch ändern kann.",
    },
    33: {
      size: "Meist beschrieben als etwa so groß wie eine Ananas — ungefähr 44 cm und etwa 1,9 kg.",
      development:
        "Die Knochen härten weiter aus, außer denen des Schädels, die meist weich und beweglich bleiben, um den Weg durch den Geburtskanal zu erleichtern.",
    },
    34: {
      size: "Etwa so groß wie eine große Melone — ungefähr 45 cm und etwa 2,1 kg.",
      development:
        "Zentralnervensystem und Lunge reifen weiter, und unter der Haut baut sich meist stetig eine schützende Fettschicht auf.",
    },
    35: {
      size: "Meist beschrieben als etwa so groß wie eine Mini-Wassermelone — ungefähr 46 cm und etwa 2,4 kg.",
      development:
        "Der Platz zum Bewegen wird meist enger, auch wenn die gewohnten Bewegungsmuster in der Regel weiterhin regelmäßig spürbar sind.",
    },
    36: {
      size: "Etwa so groß wie eine Honigmelone — ungefähr 47 cm und etwa 2,6 kg.",
      development:
        "Bald spricht man meist von einer frühen Terminschwangerschaft, und die schützende Vernix-Schicht beginnt meist dünner zu werden.",
    },
    37: {
      size: "Meist beschrieben als etwa so groß wie ein Kopf Römersalat — ungefähr 48,5 cm und etwa 2,9 kg.",
      development:
        "Ab hier spricht man meist von einer frühen Terminschwangerschaft (voll termingerecht ab 39 Wochen), und Fähigkeiten wie Saugen und Schlucken werden weiter verfeinert.",
    },
    38: {
      size: "Etwa so groß wie eine kleine Wassermelone — ungefähr 50 cm und etwa 3,1 kg.",
      development:
        "Lunge und Gehirn durchlaufen ihre letzten Reifungsschritte, und das Baby pendelt sich meist weiter in seine Geburtsposition ein.",
    },
    39: {
      size: "Meist beschrieben als etwa so groß wie ein großer Kohlkopf — ungefähr 50,5 cm und etwa 3,3 kg.",
      development:
        "Das Baby gilt zu diesem Zeitpunkt meist als vollständig entwickelt, mit Organen, die bereit sind, nach der Geburt eigenständig zu arbeiten.",
    },
    40: {
      size: "Etwa so groß wie ein kleiner Kürbis — ungefähr 51 cm und etwa 3,5 kg.",
      development:
        "Dies ist der errechnete Termin, auch wenn viele Babys davor oder danach zur Welt kommen, und letzte Details wie Fettpolster und Reflexe werden weiter abgerundet.",
    },
    41: {
      size: "Ähnlich wie letzte Woche — weiterhin etwa so groß wie ein kleiner Kürbis, ungefähr 51,5 cm und etwa 3,6 kg.",
      development:
        "Die Entwicklung ist meist inzwischen abgeschlossen, und das Wachstum setzt sich langsamer und gleichmäßiger fort als zuvor im dritten Trimester.",
    },
  },
};

const babyWeekCopyFr: BabyWeekCopy = {
  title: "Bébé cette semaine",
  multiplesNote:
    "En cas de jumeaux ou plus, les tailles et les délais varient — vos échographies donneront la vraie mesure.",
  veryEarly: {
    size: "À ce stade, il n'y a pas encore de taille à comparer — de nombreuses grossesses sont tout juste confirmées à ce moment.",
    development:
      "Les tout premiers jours après la conception sont couramment ceux de l'implantation et des toutes premières divisions cellulaires, avant que beaucoup de personnes sachent qu'elles sont enceintes.",
  },
  weeks: {
    4: {
      size: "Souvent décrit comme la taille d'une graine de pavot — environ 2 mm.",
      development:
        "L'implantation est généralement terminée vers ce moment, et les toutes premières structures du futur cerveau et de la moelle épinière commencent tout juste à se former.",
    },
    5: {
      size: "Environ la taille d'une graine de sésame — environ 3 mm.",
      development:
        "Le tube neural se referme couramment vers cette période, et la toute première forme du cœur commence à se dessiner.",
    },
    6: {
      size: "Environ la taille d'une lentille — environ 5 mm.",
      development:
        "Une activité cardiaque est couramment détectable à partir d'environ cette semaine, et de minuscules bourgeons qui deviendront les bras et les jambes apparaissent.",
    },
    7: {
      size: "Souvent décrit comme la taille d'une myrtille — environ 1 cm.",
      development:
        "Les ébauches des mains et des pieds se forment couramment, et le visage commence à développer des traits reconnaissables.",
    },
    8: {
      size: "Environ la taille d'une framboise — environ 1,6 cm et 1 gramme.",
      development:
        "Les doigts et les orteils se forment couramment, encore reliés par une fine membrane, et tous les organes principaux ont déjà commencé à se développer.",
    },
    9: {
      size: "Souvent décrit comme la taille d'un grain de raisin — environ 2,3 cm et 2 grammes.",
      development:
        "Le bébé commence couramment à avoir une allure plus nettement humaine, avec des coudes et des genoux désormais visibles.",
    },
    10: {
      size: "Environ la taille d'une fraise — environ 3 cm et 4 grammes.",
      development:
        "Les organes vitaux sont couramment en grande partie en place et continuent à se développer, et de minuscules ongles commencent à apparaître.",
    },
    11: {
      size: "Souvent décrit comme la taille d'un citron vert — environ 4 cm et 7 grammes.",
      development:
        "À partir d'environ maintenant, le bébé peut couramment être vu en train de bouger à l'échographie, même si ces mouvements ne sont généralement pas encore ressentis.",
    },
    12: {
      size: "Environ la taille d'une prune — environ 5,5 cm et 14 grammes.",
      development:
        "Les réflexes se développent, et le système digestif commence à s'entraîner aux mouvements musculaires qu'il utilisera après la naissance.",
    },
    13: {
      size: "Souvent décrit comme la taille d'une pêche — environ 7 cm et 23 grammes.",
      development:
        "Le passage d'embryon à fœtus est couramment terminé, et les cordes vocales commencent à se former.",
    },
    14: {
      size: "Environ la taille d'un citron — environ 8,5 cm et 43 grammes.",
      development:
        "Les muscles du visage sont couramment assez développés pour des expressions comme plisser les yeux ou froncer les sourcils.",
    },
    15: {
      size: "Souvent décrit comme la taille d'une pomme — environ 10 cm et 70 grammes.",
      development:
        "Le squelette durcit peu à peu, passant du cartilage souple à l'os, et le sens de l'ouïe commence à se développer.",
    },
    16: {
      size: "Environ la taille d'un avocat — environ 12 cm et 100 grammes.",
      development:
        "Le système circulatoire fonctionne couramment déjà bien, et les jambes sont nettement plus développées.",
    },
    17: {
      size: "Souvent décrit comme la taille d'un oignon — environ 13 cm et 140 grammes.",
      development:
        "Le cordon ombilical s'épaissit et se renforce couramment, et le bébé commence à accumuler un peu de graisse corporelle.",
    },
    18: {
      size: "Environ la taille d'un poivron — environ 14 cm et 190 grammes.",
      development:
        "Les oreilles atteignent couramment leur position définitive, et le bébé peut commencer à réagir aux sons venant de l'extérieur.",
    },
    19: {
      size: "Souvent décrit comme la taille d'une mangue — environ 15 cm et 240 grammes.",
      development:
        "Vers cette période, un enduit protecteur cireux appelé vernix commence couramment à recouvrir la peau, et les sens du goût et de l'odorat continuent de se développer.",
    },
    20: {
      size: "Environ la taille d'une banane — environ 25 cm et 300 grammes.",
      development:
        "Beaucoup de personnes ressentent pour la première fois des mouvements — souvent décrits comme un léger battement — à partir d'environ maintenant, bien que le moment varie beaucoup d'une grossesse à l'autre.",
    },
    21: {
      size: "Souvent décrit comme la taille d'un pamplemousse — environ 26,5 cm et 360 grammes.",
      development:
        "Les mouvements deviennent couramment plus faciles à remarquer à mesure que les muscles se renforcent, et le système digestif continue de mûrir.",
    },
    22: {
      size: "Environ la taille d'une carotte — environ 28 cm et 430 grammes.",
      development:
        "Les sens continuent de s'affiner, et les sourcils ainsi que les paupières sont couramment entièrement formés.",
    },
    23: {
      size: "Souvent décrit comme la taille d'un épi de maïs — environ 29 cm et 500 grammes.",
      development:
        "Les vaisseaux sanguins des poumons se développent couramment pour préparer la respiration après la naissance, et l'ouïe continue de mûrir.",
    },
    24: {
      size: "Environ la taille d'un melon cantaloup — environ 30 cm et 600 grammes.",
      development:
        "Les poumons continuent de développer leur structure ramifiée de voies respiratoires, et la peau devient couramment un peu moins transparente.",
    },
    25: {
      size: "Souvent décrit comme la taille d'un chou-fleur — environ 34 cm et 660 grammes.",
      development:
        "Le bébé réagit couramment aux sons familiers et au toucher, et le système nerveux continue de mûrir.",
    },
    26: {
      size: "Environ la taille d'une papaye — environ 35 cm et 760 grammes.",
      development:
        "Les yeux commencent couramment à s'ouvrir vers cette période, et les poumons commencent à produire du surfactant, une substance qui les aide à se déployer après la naissance.",
    },
    27: {
      size: "Souvent décrit comme la taille d'un chou — environ 36,5 cm et 875 grammes.",
      development:
        "Le bébé ouvre et ferme couramment les yeux, et les cycles de sommeil et d'éveil deviennent plus perceptibles.",
    },
    28: {
      size: "Environ la taille d'une aubergine — environ 37,5 cm et environ 1 kg.",
      development:
        "C'est couramment considéré comme le début du troisième trimestre, et la surface du cerveau commence à développer ses plis caractéristiques.",
    },
    29: {
      size: "Souvent décrit comme la taille d'une noix de coco — environ 38,5 cm et environ 1,15 kg.",
      development:
        "Les muscles et les poumons continuent de mûrir, et le bébé prend couramment du poids de façon régulière à partir d'environ maintenant.",
    },
    30: {
      size: "Environ la taille d'une courge butternut — environ 40 cm et environ 1,3 kg.",
      development:
        "Le bébé peut couramment ouvrir et fermer les yeux à volonté, et des globules blancs commencent à se développer pour la protection immunitaire.",
    },
    31: {
      size: "Souvent décrit comme la taille d'un petit ananas — environ 41 cm et environ 1,5 kg.",
      development:
        "Le bébé s'entraîne couramment à respirer à l'aide du liquide amniotique, et les réflexes continuent de s'affiner.",
    },
    32: {
      size: "Environ la taille d'un chou chinois — environ 42 cm et environ 1,7 kg.",
      development:
        "Les ongles des orteils sont couramment entièrement formés, et le bébé commence souvent à s'installer en position tête en bas ou autre avant la naissance, bien que cela puisse encore changer.",
    },
    33: {
      size: "Souvent décrit comme la taille d'un ananas — environ 44 cm et environ 1,9 kg.",
      development:
        "Les os continuent de durcir, sauf ceux du crâne, qui restent couramment souples pour faciliter le passage dans le bassin lors de la naissance.",
    },
    34: {
      size: "Environ la taille d'un gros melon — environ 45 cm et environ 2,1 kg.",
      development:
        "Le système nerveux central et les poumons continuent de mûrir, et une couche protectrice de graisse s'accumule couramment sous la peau.",
    },
    35: {
      size: "Souvent décrit comme la taille d'une mini pastèque — environ 46 cm et environ 2,4 kg.",
      development:
        "L'espace pour bouger devient couramment plus restreint, même si les mouvements habituels restent généralement bien ressentis.",
    },
    36: {
      size: "Environ la taille d'un melon miel — environ 47 cm et environ 2,6 kg.",
      development:
        "Le bébé sera bientôt couramment considéré comme « à terme précoce », et le vernix protecteur commence couramment à s'amincir.",
    },
    37: {
      size: "Souvent décrit comme la taille d'une laitue romaine — environ 48,5 cm et environ 2,9 kg.",
      development:
        "À partir de maintenant, la grossesse est couramment considérée comme « à terme précoce » (à terme complet dès 39 semaines), et des capacités comme téter et avaler continuent de s'affiner.",
    },
    38: {
      size: "Environ la taille d'une petite pastèque — environ 50 cm et environ 3,1 kg.",
      development:
        "Les poumons et le cerveau poursuivent leur maturation finale, et le bébé continue couramment de s'installer en position pour la naissance.",
    },
    39: {
      size: "Souvent décrit comme la taille d'un gros chou — environ 50,5 cm et environ 3,3 kg.",
      development:
        "Le bébé est couramment considéré comme pleinement développé à ce stade, avec des organes prêts à fonctionner seuls après la naissance.",
    },
    40: {
      size: "Environ la taille d'une petite citrouille — environ 51 cm et environ 3,5 kg.",
      development:
        "C'est la date prévue d'accouchement, même si beaucoup de bébés arrivent avant ou après, et les derniers détails comme les réserves de graisse et les réflexes continuent de s'affiner.",
    },
    41: {
      size: "Semblable à la semaine dernière — toujours à peu près la taille d'une petite citrouille, environ 51,5 cm et environ 3,6 kg.",
      development:
        "Le développement est couramment terminé à ce stade, et la croissance se poursuit à un rythme plus lent et plus régulier que plus tôt dans le troisième trimestre.",
    },
  },
};

const babyWeekCopyEs: BabyWeekCopy = {
  title: "El bebé esta semana",
  multiplesNote:
    "Con mellizos, gemelos o más, los tamaños y los tiempos varían — tus ecografías mostrarán la situación real.",
  veryEarly: {
    size: "A estas alturas todavía no hay un tamaño con el que comparar — muchos embarazos se están confirmando justo ahora.",
    development:
      "Los primeros días después de la concepción son habitualmente cuando ocurren la implantación y las primeras divisiones celulares, antes de que muchas personas sepan que están embarazadas.",
  },
  weeks: {
    4: {
      size: "Se suele describir como del tamaño de una semilla de amapola — unos 2 mm.",
      development:
        "La implantación suele completarse alrededor de ahora, y las primerísimas estructuras que darán lugar al cerebro y la médula espinal apenas empiezan a formarse.",
    },
    5: {
      size: "Aproximadamente del tamaño de una semilla de sésamo — unos 3 mm.",
      development:
        "El tubo neural suele cerrarse hacia este momento, y la forma más temprana del corazón empieza a esbozarse.",
    },
    6: {
      size: "Aproximadamente del tamaño de una lenteja — unos 5 mm.",
      development:
        "Suele detectarse actividad cardiaca desde aproximadamente esta semana, y aparecen pequeños brotes que darán lugar a los brazos y las piernas.",
    },
    7: {
      size: "Se suele describir como del tamaño de un arándano — alrededor de 1 cm.",
      development:
        "Suelen formarse los primeros esbozos de manos y pies, y la cara empieza a desarrollar rasgos reconocibles.",
    },
    8: {
      size: "Aproximadamente del tamaño de una frambuesa — unos 1,6 cm y 1 gramo.",
      development:
        "Los dedos de manos y pies suelen formarse, aunque todavía unidos por una membrana, y ya han comenzado a desarrollarse todos los órganos principales.",
    },
    9: {
      size: "Se suele describir como del tamaño de una uva — unos 2,3 cm y 2 gramos.",
      development:
        "El bebé suele empezar a tener un aspecto más claramente humano, con codos y rodillas ya visibles.",
    },
    10: {
      size: "Aproximadamente del tamaño de una fresa — unos 3 cm y 4 gramos.",
      development:
        "Los órganos vitales suelen estar ya en gran parte formados y siguen desarrollándose, y empiezan a formarse las uñitas.",
    },
    11: {
      size: "Se suele describir como del tamaño de una lima — unos 4 cm y 7 gramos.",
      development:
        "Desde aproximadamente ahora, el bebé a veces puede verse moviéndose en la ecografía, aunque esos movimientos normalmente todavía no se sienten.",
    },
    12: {
      size: "Aproximadamente del tamaño de una ciruela — unos 5,5 cm y 14 gramos.",
      development:
        "Se desarrollan los reflejos, y el sistema digestivo empieza a practicar los movimientos musculares que usará después de nacer.",
    },
    13: {
      size: "Se suele describir como del tamaño de un melocotón — unos 7 cm y 23 gramos.",
      development:
        "El paso de embrión a feto suele estar completo, y las cuerdas vocales empiezan a formarse.",
    },
    14: {
      size: "Aproximadamente del tamaño de un limón — unos 8,5 cm y 43 gramos.",
      development:
        "Los músculos de la cara suelen estar ya lo bastante desarrollados para expresiones como entornar los ojos o fruncir el ceño.",
    },
    15: {
      size: "Se suele describir como del tamaño de una manzana — unos 10 cm y 70 gramos.",
      development:
        "El esqueleto se va endureciendo poco a poco, pasando de cartílago blando a hueso, y el sentido del oído empieza a desarrollarse.",
    },
    16: {
      size: "Aproximadamente del tamaño de un aguacate — unos 12 cm y 100 gramos.",
      development:
        "El sistema circulatorio suele funcionar ya bastante bien, y las piernas están notablemente más desarrolladas.",
    },
    17: {
      size: "Se suele describir como del tamaño de una cebolla — unos 13 cm y 140 gramos.",
      development:
        "El cordón umbilical suele engrosarse y fortalecerse, y el bebé empieza a acumular algo de grasa corporal.",
    },
    18: {
      size: "Aproximadamente del tamaño de un pimiento — unos 14 cm y 190 gramos.",
      development:
        "Las orejas suelen alcanzar su posición definitiva, y el bebé puede empezar a responder a sonidos del exterior.",
    },
    19: {
      size: "Se suele describir como del tamaño de un mango — unos 15 cm y 240 gramos.",
      development:
        "Hacia esta época, una capa protectora cerosa llamada vérnix suele empezar a cubrir la piel, y los sentidos del gusto y el olfato siguen desarrollándose.",
    },
    20: {
      size: "Aproximadamente del tamaño de un plátano — unos 25 cm y 300 gramos.",
      development:
        "Muchas personas empiezan a sentir movimientos por primera vez — descritos a menudo como un leve aleteo — desde aproximadamente ahora, aunque el momento varía bastante de un embarazo a otro.",
    },
    21: {
      size: "Se suele describir como del tamaño de un pomelo — unos 26,5 cm y 360 gramos.",
      development:
        "Los movimientos suelen notarse cada vez con más facilidad a medida que los músculos se fortalecen, y el sistema digestivo sigue madurando.",
    },
    22: {
      size: "Aproximadamente del tamaño de una zanahoria — unos 28 cm y 430 gramos.",
      development:
        "Los sentidos continúan afinándose, y las cejas y los párpados suelen estar ya completamente formados.",
    },
    23: {
      size: "Se suele describir como del tamaño de una mazorca de maíz — unos 29 cm y 500 gramos.",
      development:
        "Los vasos sanguíneos de los pulmones suelen desarrollarse para preparar la respiración tras el nacimiento, y el oído sigue madurando.",
    },
    24: {
      size: "Aproximadamente del tamaño de un melón cantalupo — unos 30 cm y 600 gramos.",
      development:
        "Los pulmones siguen desarrollando su estructura ramificada de vías respiratorias, y la piel suele volverse algo menos transparente.",
    },
    25: {
      size: "Se suele describir como del tamaño de una coliflor — unos 34 cm y 660 gramos.",
      development:
        "El bebé suele responder a sonidos y contacto familiares, y el sistema nervioso sigue madurando.",
    },
    26: {
      size: "Aproximadamente del tamaño de una papaya — unos 35 cm y 760 gramos.",
      development:
        "Los ojos suelen empezar a abrirse hacia esta época, y los pulmones empiezan a producir surfactante, una sustancia que les ayuda a expandirse después de nacer.",
    },
    27: {
      size: "Se suele describir como del tamaño de un repollo — unos 36,5 cm y 875 gramos.",
      development:
        "El bebé suele abrir y cerrar los ojos, y los ciclos de sueño y vigilia se vuelven más perceptibles.",
    },
    28: {
      size: "Aproximadamente del tamaño de una berenjena — unos 37,5 cm y alrededor de 1 kg.",
      development:
        "Esto se suele considerar el inicio del tercer trimestre, y la superficie del cerebro empieza a desarrollar sus pliegues característicos.",
    },
    29: {
      size: "Se suele describir como del tamaño de un coco — unos 38,5 cm y alrededor de 1,15 kg.",
      development:
        "Los músculos y los pulmones siguen madurando, y el bebé suele ganar peso de forma constante desde aproximadamente ahora.",
    },
    30: {
      size: "Aproximadamente del tamaño de una calabaza butternut — unos 40 cm y alrededor de 1,3 kg.",
      development:
        "El bebé ya suele poder abrir y cerrar los ojos a voluntad, y empiezan a desarrollarse glóbulos blancos para la protección inmunitaria.",
    },
    31: {
      size: "Se suele describir como del tamaño de una piña pequeña — unos 41 cm y alrededor de 1,5 kg.",
      development:
        "El bebé suele practicar movimientos respiratorios usando el líquido amniótico, y los reflejos siguen afinándose.",
    },
    32: {
      size: "Aproximadamente del tamaño de una col china — unos 42 cm y alrededor de 1,7 kg.",
      development:
        "Las uñas de los pies suelen estar ya completamente formadas, y el bebé a menudo empieza a colocarse cabeza abajo u otra posición antes del parto, aunque todavía puede cambiar.",
    },
    33: {
      size: "Se suele describir como del tamaño de una piña — unos 44 cm y alrededor de 1,9 kg.",
      development:
        "Los huesos siguen endureciéndose, salvo los del cráneo, que suelen mantenerse blandos y flexibles para facilitar el paso por el canal del parto.",
    },
    34: {
      size: "Aproximadamente del tamaño de un melón grande — unos 45 cm y alrededor de 2,1 kg.",
      development:
        "El sistema nervioso central y los pulmones siguen madurando, y bajo la piel suele acumularse de forma constante una capa protectora de grasa.",
    },
    35: {
      size: "Se suele describir como del tamaño de una sandía mini — unos 46 cm y alrededor de 2,4 kg.",
      development:
        "Suele haber cada vez menos espacio para moverse, aunque los patrones de movimiento habituales generalmente se siguen sintiendo con regularidad.",
    },
    36: {
      size: "Aproximadamente del tamaño de un melón dulce — unos 47 cm y alrededor de 2,6 kg.",
      development:
        "Pronto se suele considerar al bebé a término temprano, y la capa protectora de vérnix suele empezar a adelgazar.",
    },
    37: {
      size: "Se suele describir como del tamaño de una lechuga romana — unos 48,5 cm y alrededor de 2,9 kg.",
      development:
        "Desde aquí el embarazo se suele considerar a término temprano (a término completo desde las 39 semanas), y habilidades como succionar y tragar se siguen perfeccionando.",
    },
    38: {
      size: "Aproximadamente del tamaño de una sandía pequeña — unos 50 cm y alrededor de 3,1 kg.",
      development:
        "Los pulmones y el cerebro completan su maduración final, y el bebé suele seguir acomodándose en posición para el nacimiento.",
    },
    39: {
      size: "Se suele describir como del tamaño de un repollo grande — unos 50,5 cm y alrededor de 3,3 kg.",
      development:
        "El bebé suele considerarse ya completamente desarrollado a estas alturas, con los órganos listos para funcionar por sí solos después de nacer.",
    },
    40: {
      size: "Aproximadamente del tamaño de una calabaza pequeña — unos 51 cm y alrededor de 3,5 kg.",
      development:
        "Esta es la fecha probable de parto, aunque muchos bebés nacen antes o después de ella, y los últimos detalles, como las reservas de grasa y los reflejos, se siguen puliendo.",
    },
    41: {
      size: "Parecido a la semana pasada — sigue siendo aproximadamente del tamaño de una calabaza pequeña, unos 51,5 cm y alrededor de 3,6 kg.",
      development:
        "El desarrollo suele estar prácticamente completo a estas alturas, y el crecimiento continúa a un ritmo más lento y constante que antes en el tercer trimestre.",
    },
  },
};

const babyWeekCopyIt: BabyWeekCopy = {
  title: "Il bambino questa settimana",
  multiplesNote:
    "Con gemelli o più bambini, dimensioni e tempi variano — le tue ecografie racconteranno la situazione reale.",
  veryEarly: {
    size: "A questo punto non c'è ancora una dimensione da confrontare — molte gravidanze vengono confermate proprio in questo periodo.",
    development:
      "I primissimi giorni dopo il concepimento sono comunemente quelli dell'impianto e delle prime divisioni cellulari, prima che molte persone sappiano di essere incinte.",
  },
  weeks: {
    4: {
      size: "Descritto comunemente come grande quanto un seme di papavero — circa 2 mm.",
      development:
        "L'impianto si completa comunemente intorno a questo periodo, e le primissime strutture che daranno origine al cervello e al midollo spinale iniziano appena a formarsi.",
    },
    5: {
      size: "Circa le dimensioni di un seme di sesamo — circa 3 mm.",
      development:
        "Il tubo neurale si chiude comunemente intorno a questo periodo, e la forma più precoce del cuore inizia a delinearsi.",
    },
    6: {
      size: "Circa le dimensioni di una lenticchia — circa 5 mm.",
      development:
        "Un'attività cardiaca è comunemente rilevabile a partire da circa questa settimana, e compaiono piccoli abbozzi che diventeranno braccia e gambe.",
    },
    7: {
      size: "Descritto comunemente come grande quanto un mirtillo — circa 1 cm.",
      development:
        "Gli abbozzi di mani e piedi si formano comunemente, e il viso inizia a sviluppare tratti riconoscibili.",
    },
    8: {
      size: "Circa le dimensioni di un lampone — circa 1,6 cm e 1 grammo.",
      development:
        "Le dita di mani e piedi si formano comunemente, anche se ancora unite da una membrana, e tutti gli organi principali hanno già iniziato a svilupparsi.",
    },
    9: {
      size: "Descritto comunemente come grande quanto un chicco d'uva — circa 2,3 cm e 2 grammi.",
      development:
        "Il bambino inizia comunemente ad avere un aspetto più chiaramente umano, con gomiti e ginocchia ormai visibili.",
    },
    10: {
      size: "Circa le dimensioni di una fragola — circa 3 cm e 4 grammi.",
      development:
        "Gli organi vitali sono comunemente già in gran parte formati e continuano a svilupparsi, e iniziano a formarsi le unghiette.",
    },
    11: {
      size: "Descritto comunemente come grande quanto un lime — circa 4 cm e 7 grammi.",
      development:
        "Da circa questo momento, il bambino può comunemente essere visto muoversi durante un'ecografia, anche se questi movimenti di solito non si sentono ancora.",
    },
    12: {
      size: "Circa le dimensioni di una susina — circa 5,5 cm e 14 grammi.",
      development:
        "I riflessi si stanno sviluppando, e l'apparato digerente inizia a esercitare i movimenti muscolari che userà dopo la nascita.",
    },
    13: {
      size: "Descritto comunemente come grande quanto una pesca — circa 7 cm e 23 grammi.",
      development:
        "Il passaggio da embrione a feto è comunemente completo, e le corde vocali iniziano a formarsi.",
    },
    14: {
      size: "Circa le dimensioni di un limone — circa 8,5 cm e 43 grammi.",
      development:
        "I muscoli del viso sono comunemente sviluppati abbastanza da permettere espressioni come socchiudere gli occhi o accigliarsi.",
    },
    15: {
      size: "Descritto comunemente come grande quanto una mela — circa 10 cm e 70 grammi.",
      development:
        "Lo scheletro si indurisce gradualmente, passando da cartilagine morbida a osso, e il senso dell'udito inizia a svilupparsi.",
    },
    16: {
      size: "Circa le dimensioni di un avocado — circa 12 cm e 100 grammi.",
      development:
        "L'apparato circolatorio funziona comunemente già abbastanza bene, e le gambe sono notevolmente più sviluppate.",
    },
    17: {
      size: "Descritto comunemente come grande quanto una cipolla — circa 13 cm e 140 grammi.",
      development:
        "Il cordone ombelicale si ispessisce e si rinforza comunemente, e il bambino inizia ad accumulare un po' di grasso corporeo.",
    },
    18: {
      size: "Circa le dimensioni di un peperone — circa 14 cm e 190 grammi.",
      development:
        "Le orecchie raggiungono comunemente la loro posizione definitiva, e il bambino potrebbe iniziare a rispondere ai suoni provenienti dall'esterno.",
    },
    19: {
      size: "Descritto comunemente come grande quanto un mango — circa 15 cm e 240 grammi.",
      development:
        "Intorno a questo periodo, uno strato protettivo ceroso chiamato vernice caseosa inizia comunemente a ricoprire la pelle, e i sensi del gusto e dell'olfatto continuano a svilupparsi.",
    },
    20: {
      size: "Circa le dimensioni di una banana — circa 25 cm e 300 grammi.",
      development:
        "Molte persone iniziano a sentire i movimenti per la prima volta — spesso descritti come un leggero svolazzare — da circa questo momento, anche se i tempi variano molto da una gravidanza all'altra.",
    },
    21: {
      size: "Descritto comunemente come grande quanto un pompelmo — circa 26,5 cm e 360 grammi.",
      development:
        "I movimenti diventano comunemente più facili da notare man mano che i muscoli si rafforzano, e l'apparato digerente continua a maturare.",
    },
    22: {
      size: "Circa le dimensioni di una carota — circa 28 cm e 430 grammi.",
      development:
        "I sensi continuano ad affinarsi, e le sopracciglia e le palpebre sono comunemente già completamente formate.",
    },
    23: {
      size: "Descritto comunemente come grande quanto una pannocchia di mais — circa 29 cm e 500 grammi.",
      development:
        "I vasi sanguigni dei polmoni si sviluppano comunemente per prepararsi alla respirazione dopo la nascita, e l'udito continua a maturare.",
    },
    24: {
      size: "Circa le dimensioni di un melone cantalupo — circa 30 cm e 600 grammi.",
      development:
        "I polmoni continuano a sviluppare la loro struttura ramificata delle vie respiratorie, e la pelle diventa comunemente un po' meno trasparente.",
    },
    25: {
      size: "Descritto comunemente come grande quanto un cavolfiore — circa 34 cm e 660 grammi.",
      development:
        "Il bambino risponde comunemente a suoni e tocchi familiari, e il sistema nervoso continua a maturare.",
    },
    26: {
      size: "Circa le dimensioni di una papaya — circa 35 cm e 760 grammi.",
      development:
        "Gli occhi iniziano comunemente ad aprirsi intorno a questo periodo, e i polmoni iniziano a produrre surfattante, una sostanza che li aiuta a espandersi dopo la nascita.",
    },
    27: {
      size: "Descritto comunemente come grande quanto un cavolo — circa 36,5 cm e 875 grammi.",
      development:
        "Il bambino apre e chiude comunemente gli occhi, e i cicli di sonno e veglia diventano più evidenti.",
    },
    28: {
      size: "Circa le dimensioni di una melanzana — circa 37,5 cm e circa 1 kg.",
      development:
        "Questo è comunemente considerato l'inizio del terzo trimestre, e la superficie del cervello inizia a sviluppare le sue caratteristiche circonvoluzioni.",
    },
    29: {
      size: "Descritto comunemente come grande quanto una noce di cocco — circa 38,5 cm e circa 1,15 kg.",
      development:
        "Muscoli e polmoni continuano a maturare, e da circa questo momento il bambino guadagna comunemente peso in modo costante.",
    },
    30: {
      size: "Circa le dimensioni di una zucca butternut — circa 40 cm e circa 1,3 kg.",
      development:
        "Il bambino ormai riesce comunemente ad aprire e chiudere gli occhi a piacimento, e i globuli bianchi iniziano a svilupparsi per la protezione immunitaria.",
    },
    31: {
      size: "Descritto comunemente come grande quanto un ananas piccolo — circa 41 cm e circa 1,5 kg.",
      development:
        "Il bambino esercita comunemente movimenti respiratori usando il liquido amniotico, e i riflessi continuano ad affinarsi.",
    },
    32: {
      size: "Circa le dimensioni di un cavolo cinese — circa 42 cm e circa 1,7 kg.",
      development:
        "Le unghie dei piedi sono comunemente già completamente formate, e il bambino inizia spesso a sistemarsi in posizione cefalica, podalica o di altro tipo in vista della nascita, anche se può ancora cambiare.",
    },
    33: {
      size: "Descritto comunemente come grande quanto un ananas — circa 44 cm e circa 1,9 kg.",
      development:
        "Le ossa continuano a indurirsi, tranne quelle del cranio, che restano comunemente morbide e flessibili per facilitare il passaggio nel canale del parto.",
    },
    34: {
      size: "Circa le dimensioni di un melone grande — circa 45 cm e circa 2,1 kg.",
      development:
        "Il sistema nervoso centrale e i polmoni continuano a maturare, e sotto la pelle si accumula comunemente in modo costante uno strato protettivo di grasso.",
    },
    35: {
      size: "Descritto comunemente come grande quanto un'anguria mini — circa 46 cm e circa 2,4 kg.",
      development:
        "Lo spazio per muoversi diventa comunemente più ridotto, anche se i movimenti abituali di solito continuano a essere sentiti regolarmente.",
    },
    36: {
      size: "Circa le dimensioni di un melone invernale — circa 47 cm e circa 2,6 kg.",
      development:
        "Il bambino sarà presto comunemente considerato a termine precoce, e lo strato protettivo di vernice caseosa inizia comunemente ad assottigliarsi.",
    },
    37: {
      size: "Descritto comunemente come grande quanto una lattuga romana — circa 48,5 cm e circa 2,9 kg.",
      development:
        "Da qui in poi la gravidanza è comunemente considerata a termine precoce (a termine pieno dalla 39ª settimana), e abilità come succhiare e deglutire continuano a perfezionarsi.",
    },
    38: {
      size: "Circa le dimensioni di un'anguria piccola — circa 50 cm e circa 3,1 kg.",
      development:
        "I polmoni e il cervello completano la loro maturazione finale, e il bambino continua comunemente a sistemarsi in posizione per la nascita.",
    },
    39: {
      size: "Descritto comunemente come grande quanto un cavolo grande — circa 50,5 cm e circa 3,3 kg.",
      development:
        "A questo punto il bambino è comunemente considerato pienamente sviluppato, con gli organi pronti a funzionare autonomamente dopo la nascita.",
    },
    40: {
      size: "Circa le dimensioni di una zucca piccola — circa 51 cm e circa 3,5 kg.",
      development:
        "Questa è la data presunta del parto, anche se molti bambini nascono prima o dopo di essa, e gli ultimi ritocchi, come le riserve di grasso e i riflessi, continuano a perfezionarsi.",
    },
    41: {
      size: "Simile alla settimana scorsa — ancora circa grande quanto una zucca piccola, circa 51,5 cm e circa 3,6 kg.",
      development:
        "Lo sviluppo è comunemente completo a questo punto, e la crescita prosegue a un ritmo più lento e costante rispetto a prima nel terzo trimestre.",
    },
  },
};

const babyWeekCopyDa: BabyWeekCopy = {
  title: "Baby i denne uge",
  multiplesNote:
    "Ved tvillinger eller flere varierer størrelse og tidspunkter – dine scanninger viser det rigtige billede.",
  veryEarly: {
    size: "Så tidligt er der endnu ikke noget at sammenligne størrelsen med – mange graviditeter bliver først bekræftet omkring nu.",
    development:
      "De allerførste dage efter undfangelsen er det typisk, at ægget sætter sig fast i livmoderen, og at de første celledelinger sker, før mange ved, at de er gravide.",
  },
  weeks: {
    4: {
      size: "Beskrives ofte som på størrelse med et valmuefrø, ca. 2 mm.",
      development:
        "Ægget er typisk ved at sætte sig helt fast omkring nu, og de allerførste strukturer, der bliver til hjerne og rygmarv, er så småt begyndt at dannes.",
    },
    5: {
      size: "Beskrives ofte som på størrelse med et sesamfrø, ca. 3 mm.",
      development:
        "Neuralrøret lukker sig typisk omkring dette tidspunkt, og den tidligste udgave af hjertet begynder at tage form.",
    },
    6: {
      size: "Omkring på størrelse med en linse, ca. 5 mm.",
      development:
        "Hjerteaktivitet kan typisk registreres fra omkring denne uge, og små knopper, der bliver til arme og ben, begynder at vise sig.",
    },
    7: {
      size: "Beskrives ofte som på størrelse med et blåbær, ca. 1 cm.",
      development:
        "Hænder og fødder er typisk ved at blive anlagt, og ansigtet begynder at få genkendelige træk.",
    },
    8: {
      size: "Omkring på størrelse med et hindbær – ca. 1,6 cm og 1 gram.",
      development:
        "Fingre og tæer er typisk ved at blive dannet, men har stadig svømmehud, og alle de store organer er begyndt at udvikle sig.",
    },
    9: {
      size: "Beskrives ofte som på størrelse med en drue – ca. 2,3 cm og 2 gram.",
      development:
        "Fosteret begynder typisk at ligne et menneske tydeligere, og albuer og knæ kan nu ses.",
    },
    10: {
      size: "Omkring på størrelse med et jordbær – ca. 3 cm og 4 gram.",
      development:
        "De vigtigste organer er typisk for det meste på plads og modner videre, og de små fingernegle begynder typisk at dannes.",
    },
    11: {
      size: "Beskrives ofte som på størrelse med en lime – ca. 4 cm og 7 gram.",
      development:
        "Babyen kan typisk ses bevæge sig på en ultralydsscanning omkring nu, selvom bevægelserne som regel endnu ikke kan mærkes.",
    },
    12: {
      size: "Omkring på størrelse med en blomme – ca. 5,5 cm og 14 gram.",
      development:
        "Reflekser er typisk under udvikling, og fordøjelsessystemet begynder at øve de muskelbevægelser, det skal bruge efter fødslen.",
    },
    13: {
      size: "Beskrives ofte som på størrelse med en fersken – ca. 7 cm og 23 gram.",
      development:
        "Overgangen fra embryo til foster er typisk fuldført nu, og stemmebåndene begynder at blive dannet.",
    },
    14: {
      size: "Omkring på størrelse med en citron – ca. 8,5 cm og 43 gram.",
      development:
        "Ansigtsmusklerne er typisk udviklet nok til udtryk som at knibe øjnene sammen og rynke panden.",
    },
    15: {
      size: "Beskrives ofte som på størrelse med et æble – ca. 10 cm og 70 gram.",
      development:
        "Skelettet er typisk ved at hærde fra blød brusk til knogle, og høresansen begynder at udvikle sig.",
    },
    16: {
      size: "Omkring på størrelse med en avocado – ca. 12 cm og 100 gram.",
      development:
        "Kredsløbet fungerer typisk godt, og benene er tydeligt mere udviklede.",
    },
    17: {
      size: "Beskrives ofte som på størrelse med et løg – ca. 13 cm og 140 gram.",
      development:
        "Navlestrengen bliver typisk tykkere og stærkere, og babyen begynder at lægge en lille smule kropsfedt på.",
    },
    18: {
      size: "Omkring på størrelse med en peberfrugt – ca. 14 cm og 190 gram.",
      development:
        "Ørerne er typisk ved at nå deres endelige placering, og babyen begynder måske at reagere på lyde udefra.",
    },
    19: {
      size: "Beskrives ofte som på størrelse med en mango – ca. 15 cm og 240 gram.",
      development:
        "Et beskyttende, vokslignende lag kaldet fosterfedt begynder typisk at dække huden omkring nu, og smags- og lugtesansen udvikler sig videre.",
    },
    20: {
      size: "Omkring på størrelse med en banan – ca. 25 cm og 300 gram.",
      development:
        "Mange begynder at mærke bevægelser – ofte beskrevet som flagren – for første gang fra omkring nu, men tidspunktet varierer ret meget fra graviditet til graviditet.",
    },
    21: {
      size: "Beskrives ofte som på størrelse med en grapefrugt – ca. 26,5 cm og 360 gram.",
      development:
        "Bevægelserne bliver typisk lettere at mærke, efterhånden som musklerne bliver stærkere, og fordøjelsessystemet modner videre.",
    },
    22: {
      size: "Omkring på størrelse med en gulerod – ca. 28 cm og 430 gram.",
      development:
        "Sanserne bliver skarpere, og øjenbryn og øjenlåg er typisk fuldt dannede.",
    },
    23: {
      size: "Beskrives ofte som på størrelse med en majskolbe – ca. 29 cm og 500 gram.",
      development:
        "Blodkarrene i lungerne er typisk under udvikling for at gøre klar til at trække vejret efter fødslen, og hørelsen modner videre.",
    },
    24: {
      size: "Omkring på størrelse med en cantaloupemelon – ca. 30 cm og 600 gram.",
      development:
        "Lungerne udvikler videre deres forgrenede luftveje, og huden bliver typisk en smule mindre gennemsigtig.",
    },
    25: {
      size: "Beskrives ofte som på størrelse med en blomkål – ca. 34 cm og 660 gram.",
      development:
        "Babyen reagerer typisk på kendte lyde og berøring, og nervesystemet modner videre.",
    },
    26: {
      size: "Omkring på størrelse med en papaya – ca. 35 cm og 760 gram.",
      development:
        "Øjnene begynder typisk at åbne sig omkring dette tidspunkt, og lungerne begynder at danne surfaktant, et stof, der hjælper dem med at folde sig ud efter fødslen.",
    },
    27: {
      size: "Beskrives ofte som på størrelse med et kålhoved – ca. 36,5 cm og 875 gram.",
      development:
        "Babyen åbner og lukker typisk øjnene, og søvn- og vågenperioderne bliver mere tydelige.",
    },
    28: {
      size: "Omkring på størrelse med en aubergine – ca. 37,5 cm og ca. 1 kg.",
      development:
        "Det regnes typisk for starten på tredje trimester, og hjernens overflade begynder at udvikle sine karakteristiske folder.",
    },
    29: {
      size: "Beskrives ofte som på størrelse med en kokosnød – ca. 38,5 cm og ca. 1,15 kg.",
      development:
        "Musklerne og lungerne modner videre, og babyen tager typisk støt på i vægt fra omkring nu.",
    },
    30: {
      size: "Omkring på størrelse med et butternutgræskar – ca. 40 cm og ca. 1,3 kg.",
      development:
        "Babyen kan typisk åbne og lukke øjnene efter eget ønske, og hvide blodlegemer begynder at udvikle sig som immunforsvar.",
    },
    31: {
      size: "Beskrives ofte som på størrelse med en lille ananas – ca. 41 cm og ca. 1,5 kg.",
      development:
        "Babyen øver typisk åndedrætsbevægelser ved hjælp af fostervandet, og refleksene bliver skarpere.",
    },
    32: {
      size: "Omkring på størrelse med en kinakål – ca. 42 cm og ca. 1,7 kg.",
      development:
        "Tånegle er typisk fuldt dannede, og babyen er ofte ved at falde til i en stilling med hovedet nedad eller en anden stilling inden fødslen, selvom det stadig kan ændre sig.",
    },
    33: {
      size: "Beskrives ofte som på størrelse med en ananas – ca. 44 cm og ca. 1,9 kg.",
      development:
        "Knoglerne hærder videre, bortset fra kraniet, som typisk forbliver blødt og fleksibelt, så det er lettere at komme gennem fødselskanalen.",
    },
    34: {
      size: "Omkring på størrelse med en stor melon – ca. 45 cm og ca. 2,1 kg.",
      development:
        "Centralnervesystemet og lungerne modner videre, og et beskyttende lag fedt bygges typisk støt op under huden.",
    },
    35: {
      size: "Beskrives ofte som på størrelse med en mini-vandmelon – ca. 46 cm og ca. 2,4 kg.",
      development:
        "Der er typisk mindre plads til at bevæge sig, efterhånden som det bliver trangere, men faste bevægelsesmønstre kan stadig typisk mærkes.",
    },
    36: {
      size: "Omkring på størrelse med en honningmelon – ca. 47 cm og ca. 2,6 kg.",
      development:
        "Babyen regnes typisk snart for tidligt fuldbåren, og det beskyttende lag af fosterfedt begynder typisk at blive tyndere.",
    },
    37: {
      size: "Beskrives ofte som på størrelse med et hoved romainesalat – ca. 48,5 cm og ca. 2,9 kg.",
      development:
        "Herfra regnes graviditeten typisk for tidligt fuldbåren (fuld termin fra uge 39), og færdigheder som at suge og synke bliver finjusteret.",
    },
    38: {
      size: "Omkring på størrelse med en lille vandmelon – ca. 50 cm og ca. 3,1 kg.",
      development:
        "Lungerne og hjernen modner de sidste skridt, og babyen falder typisk videre til rette i sin stilling til fødslen.",
    },
    39: {
      size: "Beskrives ofte som på størrelse med et stort kålhoved – ca. 50,5 cm og ca. 3,3 kg.",
      development:
        "Babyen regnes typisk for fuldt udviklet nu, med organer, der er klar til at fungere på egen hånd efter fødslen.",
    },
    40: {
      size: "Omkring på størrelse med et lille græskar – ca. 51 cm og ca. 3,5 kg.",
      development:
        "Det er den beregnede termin, selvom mange babyer kommer før eller efter, og de sidste detaljer som fedtlag og reflekser bliver færdige.",
    },
    41: {
      size: "Omtrent som sidste uge, et lille græskar – ca. 51,5 cm og ca. 3,6 kg.",
      development:
        "Udviklingen er typisk færdig nu, og væksten fortsætter i et langsommere og mere stabilt tempo end tidligere i tredje trimester.",
    },
  },
};
const babyWeekCopyMs: BabyWeekCopy = {
  title: "Bayi minggu ini",
  multiplesNote:
    "Dengan kembar atau lebih, saiz dan masa berbeza-beza — imbasan anda yang menunjukkan keadaan sebenar.",
  veryEarly: {
    size: "Pada peringkat seawal ini belum ada saiz untuk dibandingkan — ramai kehamilan baru sahaja disahkan sekitar waktu ini.",
    development:
      "Hari-hari terawal selepas persenyawaan lazimnya ialah waktu pelekapan dan pembahagian sel pertama berlaku, sebelum ramai orang tahu bahawa mereka hamil.",
  },
  weeks: {
    4: {
      size: "Lazim digambarkan sebesar sebiji popi, kira-kira 2 mm.",
      development:
        "Pelekapan lazimnya selesai sekitar waktu ini, dan struktur pertama yang akan menjadi otak dan saraf tunjang baru mula terbentuk.",
    },
    5: {
      size: "Lazim digambarkan sebesar sebiji bijan, kira-kira 3 mm.",
      development:
        "Tiub saraf lazimnya tertutup sekitar waktu ini, dan bentuk jantung yang paling awal mula terbentuk.",
    },
    6: {
      size: "Kira-kira sebesar sebiji lentil, kira-kira 5 mm.",
      development:
        "Degupan jantung lazimnya boleh dikesan dari sekitar minggu ini, dan tunas kecil yang akan menjadi lengan dan kaki mula muncul.",
    },
    7: {
      size: "Lazim digambarkan sebesar sebiji beri biru, kira-kira 1 cm.",
      development:
        "Permulaan tangan dan kaki lazimnya sedang terbentuk, dan wajah mula membentuk ciri yang boleh dikenali.",
    },
    8: {
      size: "Kira-kira sebesar sebiji raspberi — kira-kira 1.6 cm dan 1 gram.",
      development:
        "Jari tangan dan kaki lazimnya sedang terbentuk, walaupun masih bersambung oleh selaput, dan semua organ utama telah mula berkembang.",
    },
    9: {
      size: "Lazim digambarkan sebesar sebiji anggur — kira-kira 2.3 cm dan 2 gram.",
      development:
        "Bayi yang sedang berkembang lazimnya mula kelihatan lebih jelas seperti manusia, dengan siku dan lutut kini kelihatan.",
    },
    10: {
      size: "Kira-kira sebesar sebiji strawberi — kira-kira 3 cm dan 4 gram.",
      development:
        "Organ penting lazimnya sudah hampir semuanya terbentuk dan terus matang, dan kuku jari yang kecil lazimnya mula terbentuk.",
    },
    11: {
      size: "Lazim digambarkan sebesar sebiji limau nipis — kira-kira 4 cm dan 7 gram.",
      development:
        "Bayi lazimnya boleh dilihat bergerak pada ultrabunyi sekitar waktu ini, walaupun pergerakan ini biasanya belum dapat dirasai.",
    },
    12: {
      size: "Kira-kira sebesar sebiji plum — kira-kira 5.5 cm dan 14 gram.",
      development:
        "Refleks lazimnya sedang berkembang, dan sistem penghadaman mula melatih pergerakan otot yang akan digunakannya selepas lahir.",
    },
    13: {
      size: "Lazim digambarkan sebesar sebiji pic — kira-kira 7 cm dan 23 gram.",
      development:
        "Peralihan daripada embrio kepada janin lazimnya sudah selesai pada waktu ini, dan pita suara mula terbentuk.",
    },
    14: {
      size: "Kira-kira sebesar sebiji lemon — kira-kira 8.5 cm dan 43 gram.",
      development:
        "Otot muka lazimnya cukup berkembang untuk riak seperti mengecilkan mata dan berkerut dahi.",
    },
    15: {
      size: "Lazim digambarkan sebesar sebiji epal — kira-kira 10 cm dan 70 gram.",
      development:
        "Rangka lazimnya semakin keras daripada rawan lembut menjadi tulang, dan deria pendengaran mula berkembang.",
    },
    16: {
      size: "Kira-kira sebesar sebiji avokado — kira-kira 12 cm dan 100 gram.",
      development:
        "Sistem peredaran darah lazimnya berfungsi dengan baik, dan kaki jelas lebih berkembang.",
    },
    17: {
      size: "Lazim digambarkan sebesar sebiji bawang — kira-kira 13 cm dan 140 gram.",
      development:
        "Tali pusat lazimnya semakin tebal dan kuat, dan bayi mula menyimpan sedikit lemak badan.",
    },
    18: {
      size: "Kira-kira sebesar sebiji lada benggala — kira-kira 14 cm dan 190 gram.",
      development:
        "Telinga lazimnya sampai ke kedudukan akhirnya, dan bayi mungkin mula bertindak balas terhadap bunyi dari luar badan.",
    },
    19: {
      size: "Lazim digambarkan sebesar sebiji mangga — kira-kira 15 cm dan 240 gram.",
      development:
        "Lapisan berlilin pelindung yang dipanggil verniks lazimnya mula menutupi kulit sekitar waktu ini, dan deria rasa serta bau terus berkembang.",
    },
    20: {
      size: "Kira-kira sebesar sebiji pisang — kira-kira 25 cm dan 300 gram.",
      development:
        "Ramai orang mula merasai pergerakan buat kali pertama — sering digambarkan seperti kepakan halus — dari sekitar waktu ini, walaupun masanya agak berbeza antara satu kehamilan dengan yang lain.",
    },
    21: {
      size: "Lazim digambarkan sebesar sebiji limau gedang — kira-kira 26.5 cm dan 360 gram.",
      development:
        "Pergerakan lazimnya semakin mudah disedari apabila otot menjadi kuat, dan sistem penghadaman terus matang.",
    },
    22: {
      size: "Kira-kira sebesar sebatang lobak merah — kira-kira 28 cm dan 430 gram.",
      development:
        "Deria terus menjadi lebih tajam, dan kening serta kelopak mata lazimnya telah terbentuk sepenuhnya.",
    },
    23: {
      size: "Lazim digambarkan sebesar sebatang jagung — kira-kira 29 cm dan 500 gram.",
      development:
        "Saluran darah dalam paru-paru lazimnya sedang berkembang untuk bersedia bagi pernafasan selepas lahir, dan pendengaran terus matang.",
    },
    24: {
      size: "Kira-kira sebesar sebiji rock melon — kira-kira 30 cm dan 600 gram.",
      development:
        "Paru-paru terus membentuk struktur saluran udara yang bercabang, dan kulit lazimnya menjadi sedikit kurang lutsinar.",
    },
    25: {
      size: "Lazim digambarkan sebesar sebiji kobis bunga — kira-kira 34 cm dan 660 gram.",
      development:
        "Bayi lazimnya bertindak balas terhadap bunyi dan sentuhan yang biasa, dan sistem saraf terus matang.",
    },
    26: {
      size: "Kira-kira sebesar sebiji betik — kira-kira 35 cm dan 760 gram.",
      development:
        "Mata lazimnya mula terbuka sekitar waktu ini, dan paru-paru mula menghasilkan surfaktan, bahan yang membantunya mengembang selepas lahir.",
    },
    27: {
      size: "Lazim digambarkan sebesar sebiji kubis — kira-kira 36.5 cm dan 875 gram.",
      development:
        "Bayi lazimnya membuka dan menutup mata, dan kitaran tidur-jaga menjadi lebih ketara.",
    },
    28: {
      size: "Kira-kira sebesar sebiji terung — kira-kira 37.5 cm dan kira-kira 1 kg.",
      development:
        "Ini lazimnya dianggap permulaan trimester ketiga, dan permukaan otak mula membentuk lipatan cirinya.",
    },
    29: {
      size: "Lazim digambarkan sebesar sebiji kelapa — kira-kira 38.5 cm dan kira-kira 1.15 kg.",
      development:
        "Otot dan paru-paru terus matang, dan bayi lazimnya bertambah berat dengan stabil dari sekitar waktu ini.",
    },
    30: {
      size: "Kira-kira sebesar sebiji labu butternut — kira-kira 40 cm dan kira-kira 1.3 kg.",
      development:
        "Bayi lazimnya boleh membuka dan menutup mata mengikut kehendaknya, dan sel darah putih mula berkembang untuk perlindungan imun.",
    },
    31: {
      size: "Lazim digambarkan sebesar sebiji nanas kecil — kira-kira 41 cm dan kira-kira 1.5 kg.",
      development:
        "Bayi lazimnya melatih gerakan pernafasan menggunakan cecair amnion, dan refleks terus menjadi lebih tajam.",
    },
    32: {
      size: "Kira-kira sebesar sebiji sawi putih — kira-kira 42 cm dan kira-kira 1.7 kg.",
      development:
        "Kuku kaki lazimnya telah terbentuk sepenuhnya, dan bayi sering mula menetap dalam kedudukan kepala di bawah atau kedudukan lain sebelum lahir, walaupun ini masih boleh berubah.",
    },
    33: {
      size: "Lazim digambarkan sebesar sebiji nanas — kira-kira 44 cm dan kira-kira 1.9 kg.",
      development:
        "Tulang terus mengeras, kecuali tengkorak yang lazimnya kekal lembut dan fleksibel untuk memudahkan laluan melalui saluran kelahiran.",
    },
    34: {
      size: "Kira-kira sebesar sebiji tembikai susu besar — kira-kira 45 cm dan kira-kira 2.1 kg.",
      development:
        "Sistem saraf pusat dan paru-paru terus matang, dan lapisan lemak pelindung lazimnya terbina dengan stabil di bawah kulit.",
    },
    35: {
      size: "Lazim digambarkan sebesar sebiji tembikai mini — kira-kira 46 cm dan kira-kira 2.4 kg.",
      development:
        "Lazimnya ruang untuk bergerak semakin kurang apabila ruang menjadi lebih sempit, walaupun corak pergerakan yang tetap masih lazim dirasai.",
    },
    36: {
      size: "Kira-kira sebesar sebiji tembikai susu — kira-kira 47 cm dan kira-kira 2.6 kg.",
      development:
        "Bayi lazimnya akan dianggap cukup bulan awal tidak lama lagi, dan lapisan pelindung verniks lazimnya mula menipis.",
    },
    37: {
      size: "Lazim digambarkan sebesar sebatang salad romaine — kira-kira 48.5 cm dan kira-kira 2.9 kg.",
      development:
        "Dari sini kehamilan lazimnya dianggap cukup bulan awal (cukup bulan penuh dari 39 minggu), dan kemahiran seperti menghisap dan menelan terus dimantapkan.",
    },
    38: {
      size: "Kira-kira sebesar sebiji tembikai kecil — kira-kira 50 cm dan kira-kira 3.1 kg.",
      development:
        "Paru-paru dan otak terus menjalani kematangan akhir, dan bayi lazimnya terus menetap dalam kedudukan untuk dilahirkan.",
    },
    39: {
      size: "Lazim digambarkan sebesar sebiji kubis besar — kira-kira 50.5 cm dan kira-kira 3.3 kg.",
      development:
        "Bayi lazimnya dianggap telah berkembang sepenuhnya pada waktu ini, dengan organ sedia berfungsi sendiri selepas lahir.",
    },
    40: {
      size: "Kira-kira sebesar sebiji labu kecil — kira-kira 51 cm dan kira-kira 3.5 kg.",
      development:
        "Ini ialah anggaran tarikh jangkaan bersalin, walaupun ramai bayi lahir sebelum atau selepasnya, dan sentuhan akhir seperti lapisan lemak dan refleks terus dimantapkan.",
    },
    41: {
      size: "Hampir sama seperti minggu lepas, sebiji labu kecil — kira-kira 51.5 cm dan kira-kira 3.6 kg.",
      development:
        "Perkembangan lazimnya sudah lengkap pada waktu ini, dengan pertumbuhan berterusan pada kadar yang lebih perlahan dan stabil berbanding awal trimester ketiga.",
    },
  },
};


const babyWeekCopyCatalog: Record<InterfaceLanguage, BabyWeekCopy> = {
  en: babyWeekCopyEn,
  ru: babyWeekCopyRu,
  es: babyWeekCopyEs,
  de: babyWeekCopyDe,
  fr: babyWeekCopyFr,
  it: babyWeekCopyIt,
  da: babyWeekCopyDa,
  ms: babyWeekCopyMs,
};

export type { BabyWeekCopy };

export function getBabyWeekCopy(language: string | null | undefined) {
  return babyWeekCopyCatalog[resolveCopyLanguage(language)];
}
