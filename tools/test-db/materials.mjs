// More made-up materials for the test copy, one for each level. Works in node (seed.mjs) and in the browser.
const LEVELS = [
  ['beg', 'Beginner', 'A1', '#0E7490', [
    ['Hello!', 'My name [is] Dana. I [am] from Almaty.', 'What is your name'], ['Numbers and age', 'How old [are] you? I [am] ten.', 'I am twenty years old'],
    ['My family', 'This [is] my mother. These [are] my brothers.', 'She is my sister'], ['This is, these are', 'This [is] a book. These [are] pens.', 'These are my books'],
    ['Colours and things', 'The apple [is] red. My shoes [are] black.', 'My bag is green'], ['My day', 'I [get] up at seven. I [go] to school at eight.', 'I have breakfast at home']]],
  ['ele', 'Elementary', 'A1+', '#15803D', [
    ['Daily routine', 'He [gets] up early. They [get] up late.', 'She goes to work by bus'], ['There is, there are', 'There [is] a sofa here. There [are] two chairs.', 'There is a park near my house'],
    ['Can and can’t', 'I [can] swim, but I [can’t] drive.', 'She can play the piano'], ['Food and shopping', 'How [much] milk do we need? How [many] eggs do we need?', 'I would like some tea'],
    ['Was and were', 'I [was] at home. They [were] at work.', 'We were at the cinema yesterday'], ['Holidays', 'We [went] to the sea. I [saw] a whale.', 'They had a great holiday']]],
  ['pre', 'Pre-Intermediate', 'A2+', '#A16207', [
    ['Past Continuous', 'I [was] reading when he [called].', 'They were playing football at five'], ['Present Perfect', 'I have [been] to London. She has [seen] this film.', 'Have you ever been to Paris'],
    ['Going to and will', 'Look at the clouds! It is [going] to rain.', 'I will help you with this'], ['Comparing things', 'This car is [faster] than that one. It is the [best] car here.', 'She is taller than her brother'],
    ['Must and have to', 'You [must] stop at a red light. I don’t [have] to get up early on Sunday.', 'You have to wear a uniform'], ['First Conditional', 'If it [rains], we [will] stay at home.', 'If you study you will pass']]],
  ['int', 'Intermediate', 'B1', '#1D4ED8', [
    ['Present Perfect Continuous', 'I have [been] waiting for an hour.', 'She has been working here since May'], ['Used to', 'I [used] to live in a village.', 'He used to play chess'],
    ['Second Conditional', 'If I [had] more time, I [would] travel more.', 'I would buy it if I could'], ['Passive voice', 'This house [was] built in 1990. English [is] spoken here.', 'The letter was sent yesterday'],
    ['Reported speech', 'She said that she [was] tired.', 'He told me that he was busy'], ['Relative clauses', 'The man [who] called is my uncle. The book [which] I read was long.', 'This is the place where we met']]],
  ['upp', 'Upper-Intermediate', 'B2', '#BE123C', [
    ['Third Conditional', 'If I [had] known, I [would] have called you.', 'We would have won if we had tried'], ['Past modals', 'You [should] have told me. He [must] have forgotten.', 'She might have missed the train'],
    ['Wish and if only', 'I wish I [knew] the answer. If only I [had] listened.', 'I wish I had more time'], ['Future Perfect', 'By June I will [have] finished the course.', 'They will have left by noon'],
    ['Inversion', 'Never [have] I seen such a view. Rarely [does] he complain.', 'Not only is it cheap'], ['Causative have', 'I [had] my hair cut. She is going to [have] her car repaired.', 'We had the house painted']]],
];
export const MATERIALS = LEVELS.map(([p, title, level, color, topics]) => ({ id: `mat_${p}`, title: `English ${title}`, desc: `${level}, выдуманные уроки для пробы`, color,
  lessons: topics.map(([topic, gaps, sentence], i) => {
    const n = i + 1, ex = (k, type, name, data) => ({ id: `${p}ex${n}_${k}`, type, title: name, hidden: false, data });
    return { id: `${p}${n}`, materialId: `mat_${p}`, title: `${n}. ${topic}`, level: level.slice(0, 2), overview: { level, minutes: 15, description: `A made-up lesson: ${topic}.` }, sections: [
      { id: `${p}s${n}a`, title: 'Grammar', skill: 'grammar', ex: [ex(1, 'note', 'Правило', { color: 'blue', text: `Короткое правило по теме ${topic}.` }), ex(2, 'gap_input', 'Впишите слово', { text: gaps }), ex(3, 'order_sentence', 'Соберите предложение', { items: [sentence] })] },
      { id: `${p}s${n}b`, title: 'Writing', skill: 'writing', ex: [ex(4, 'essay', 'Напишите сами', { prompt: `Напишите 5 предложений по теме ${topic}.` })] }] };
  }) }));
// Puts them into S; the caller saves.
export const addMaterials = (S, owner) => { for (const m of MATERIALS) if (!S.materials.some(x => x.id === m.id)) { for (const l of m.lessons) S.lessons[l.id] = JSON.parse(JSON.stringify(l)); S.materials.push({ ...m, ownerId: owner, created: 1, lessons: m.lessons.map(l => l.id) }); } };
