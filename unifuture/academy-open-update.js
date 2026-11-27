/* Public records transcribed from the named row in each annual RAEX table. */
(() => {
  'use strict';
  const scope = 'Саратовская государственная юридическая академия, предметная область «Право»';
  const editions = [
    {year:2025, published:'2025-04-24', rank:20, score:53.37, url:'https://raex-rr.com/education/subject_ranking/law/2025/'},
    {year:2026, published:'2026-05-13', rank:18, score:55.09, url:'https://raex-rr.com/education/subject_ranking/law/2026/'}
  ];
  const records = [];
  for (const edition of editions) {
    const source = {
      year:edition.year, published:edition.published, url:edition.url,
      methodUrl:edition.url+'methods/', scope
    };
    records.push({
      ...source, key:'raex_law_rank', label:'Место в рейтинге по праву',
      value:edition.rank, unit:'место',
      locator:'Строка «Саратовская государственная юридическая академия», столбец «№»',
      definition:'Порядковый номер Академии в опубликованной таблице своего года.'
    }, {
      ...source, key:'raex_law_score', label:'Балл предметного рейтинга',
      value:edition.score, unit:'балла',
      locator:'Строка «Саратовская государственная юридическая академия», столбец «Балл»',
      definition:'Итоговый балл, присвоенный Академии в данном выпуске предметного рейтинга RAEX.'
    });
  }
  window.UFAcademyOpenUpdate = {
    title:'Положение в рейтинге RAEX по праву',
    publisher:'RAEX', records,
    crosscheckUrl:'https://raex-rr.com/database/vuz/10019311/',
    note:'Год обозначает выпуск рейтинга. В 2026 году Академия поднялась с 20-го на 18-е место. Позиция зависит от результатов других участников. Сравнение баллов требует учета методики соответствующего выпуска.'
  };
})();
