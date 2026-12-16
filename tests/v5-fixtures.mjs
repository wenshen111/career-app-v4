// v5 测试用的假情报（结构照 career-feed 的真文件）
export const claudeFeed = {
  src: 'claude', updated: '2026-12-06T07:50:00+01:00',
  items: [
    { id: 'claude-2026-12-05-intl', kind: '联合国', title: 'INTERNSHIP: General', org: '某国际组织', loc: '某城', deadline: '2099-12-31', imp: 3, why: 'Claude 的看法：资格够，但没报酬。', link: 'https://example.org/job/1', found: '2026-12-05', key: 'example.org/job/1' },
    { id: 'claude-2026-12-05-visa', kind: '热点', title: '某国工作签证 2027 年工资门槛公布', org: '某国政府', loc: '某国', deadline: '', imp: 4, why: '比 2026 年各涨了约 €2,400。', link: 'https://example.org/blue', found: '2026-12-05', key: 'example.org/blue' },
    { id: 'claude-2026-12-04-summer', kind: '学校', title: 'Summer School 2027 六周志愿项目', org: '某研究所', loc: '某城', deadline: '2099-01-07', imp: 3, why: 'Claude：住宿免费，路费自理。', link: 'https://example.org/summer', found: '2026-12-04', key: 'example.org/summer' },
  ],
  todos: [{ id: 'claude-todo-2026-12-05-1', key: '问推荐信', t: '问两位老师能不能写推荐信', due: '2099-01-01' }],
};
export const gptFeed = {
  src: 'gpt', updated: '2026-12-06T08:45:00+01:00',
  items: [
    { id: 'gpt-2026-12-05-summer', kind: '学校', title: 'Summer School 2027：六周志愿项目', org: '某研究所', loc: '某城', deadline: '2099-01-07', imp: 3, why: 'GPT：有伙食补贴，值得申请。', link: 'https://example.org/summer', found: '2026-12-05', key: 'example.org/summer' },
  ],
  todos: [],
};
