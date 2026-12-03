/* 66권 목록 (개신교 정경). [id, English, 한글, 장 수] — 번역본이 달라도 공용. */
(function (root) {
  var BT = (root.BT = root.BT || {});
  var R = [
    ["GEN","Genesis","창세기",50],["EXO","Exodus","출애굽기",40],["LEV","Leviticus","레위기",27],["NUM","Numbers","민수기",36],["DEU","Deuteronomy","신명기",34],
    ["JOS","Joshua","여호수아",24],["JDG","Judges","사사기",21],["RUT","Ruth","룻기",4],["1SA","1 Samuel","사무엘상",31],["2SA","2 Samuel","사무엘하",24],
    ["1KI","1 Kings","열왕기상",22],["2KI","2 Kings","열왕기하",25],["1CH","1 Chronicles","역대상",29],["2CH","2 Chronicles","역대하",36],["EZR","Ezra","에스라",10],
    ["NEH","Nehemiah","느헤미야",13],["EST","Esther","에스더",10],["JOB","Job","욥기",42],["PSA","Psalms","시편",150],["PRO","Proverbs","잠언",31],
    ["ECC","Ecclesiastes","전도서",12],["SNG","Song of Solomon","아가",8],["ISA","Isaiah","이사야",66],["JER","Jeremiah","예레미야",52],["LAM","Lamentations","예레미야애가",5],
    ["EZK","Ezekiel","에스겔",48],["DAN","Daniel","다니엘",12],["HOS","Hosea","호세아",14],["JOL","Joel","요엘",3],["AMO","Amos","아모스",9],
    ["OBA","Obadiah","오바댜",1],["JON","Jonah","요나",4],["MIC","Micah","미가",7],["NAM","Nahum","나훔",3],["HAB","Habakkuk","하박국",3],
    ["ZEP","Zephaniah","스바냐",3],["HAG","Haggai","학개",2],["ZEC","Zechariah","스가랴",14],["MAL","Malachi","말라기",4],
    ["MAT","Matthew","마태복음",28],["MRK","Mark","마가복음",16],["LUK","Luke","누가복음",24],["JHN","John","요한복음",21],["ACT","Acts","사도행전",28],
    ["ROM","Romans","로마서",16],["1CO","1 Corinthians","고린도전서",16],["2CO","2 Corinthians","고린도후서",13],["GAL","Galatians","갈라디아서",6],["EPH","Ephesians","에베소서",6],
    ["PHP","Philippians","빌립보서",4],["COL","Colossians","골로새서",4],["1TH","1 Thessalonians","데살로니가전서",5],["2TH","2 Thessalonians","데살로니가후서",3],["1TI","1 Timothy","디모데전서",6],
    ["2TI","2 Timothy","디모데후서",4],["TIT","Titus","디도서",3],["PHM","Philemon","빌레몬서",1],["HEB","Hebrews","히브리서",13],["JAS","James","야고보서",5],
    ["1PE","1 Peter","베드로전서",5],["2PE","2 Peter","베드로후서",3],["1JN","1 John","요한일서",5],["2JN","2 John","요한이서",1],["3JN","3 John","요한삼서",1],
    ["JUD","Jude","유다서",1],["REV","Revelation","요한계시록",22]
  ];
  BT.BOOKS = R.map(function (r) { return { id: r[0], en: r[1], ko: r[2], ch: r[3] }; });
})(typeof window !== "undefined" ? window : globalThis);
