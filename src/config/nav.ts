export interface NavLeaf {
  id: string;
  label: string;
  route: string;
}

export interface NavGroup {
  id: string;
  label: string;
  icon: string;
  route: string;
  children?: NavLeaf[];
  grand?: Array<{ label: string; route: string }>;
}

/** 按 PRD 第 4 节 3-4 级页面结构建表 */
export const NAV: NavGroup[] = [
  {
    id: 'workbench',
    label: '工作台',
    icon: '◈',
    route: '/workbench'
  },
  {
    id: 'knowledge',
    label: '知识库 / 素材库',
    icon: '◍',
    route: '/knowledge',
    children: [
      { id: 'k-intro', label: '公司介绍', route: '/knowledge?cat=intro' },
      { id: 'k-scene', label: '场景照片', route: '/knowledge?cat=scene' },
      { id: 'k-product', label: '产品图', route: '/knowledge?cat=product' },
      { id: 'k-person', label: '人物出镜照', route: '/knowledge?cat=person' },
      { id: 'k-doc', label: '文档', route: '/knowledge?cat=doc' }
    ],
    grand: [{ label: '文档解析与向量化', route: '/knowledge?view=parse' }]
  },
  {
    id: 'plan',
    label: '营销计划',
    icon: '◇',
    route: '/plan',
    children: [
      { id: 'p-list', label: '计划列表', route: '/plan' },
      { id: 'p-template', label: '方案模板库', route: '/plan?view=template' }
    ]
  },
  {
    id: 'content',
    label: '内容生产',
    icon: '◆',
    route: '/content',
    children: [
      { id: 'c-image', label: '图片生成', route: '/content?type=image' },
      { id: 'c-copy', label: '图文生成', route: '/content?type=copywriting' },
      { id: 'c-poster', label: '海报生成', route: '/content?type=poster' },
      { id: 'c-video', label: '短视频生成', route: '/content?type=video' }
    ],
    grand: [
      { label: '产品介绍', route: '/content?type=video&scene=产品介绍' },
      { label: '古代创意', route: '/content?type=video&scene=古代创意' },
      { label: '短剧', route: '/content?type=video&scene=短剧' },
      { label: '带货', route: '/content?type=video&scene=带货' },
      { label: '音乐产品结合', route: '/content?type=video&scene=音乐产品结合' },
      { label: '多维度产品展示', route: '/content?type=video&scene=多维度产品展示' },
      { label: '虚拟/植入人物形象', route: '/content?type=video&scene=虚拟人物' }
    ]
  },
  {
    id: 'video',
    label: '视频中心',
    icon: '▷',
    route: '/video',
    children: [
      { id: 'v-template', label: '爆款视频模板', route: '/video?tab=template' },
      { id: 'v-breakdown', label: '爆款视频拆解', route: '/video?tab=breakdown' },
      { id: 'v-mine', label: '我的视频', route: '/video?tab=mine' }
    ]
  },
  {
    id: 'settings',
    label: '模型与后台配置',
    icon: '⚙',
    route: '/settings',
    children: [
      { id: 's-model', label: '模型管理', route: '/settings?tab=model' },
      { id: 's-backend', label: '后台配置', route: '/settings?tab=backend' },
      { id: 's-export', label: '文档导出中心', route: '/settings?tab=export' }
    ]
  },
  {
    id: 'mobile',
    label: '移动端控制',
    icon: '⧉',
    route: '/mobile',
    children: [
      { id: 'm-qr', label: '扫码连接', route: '/mobile?tab=qr' },
      { id: 'm-task', label: '远程任务控制', route: '/mobile?tab=task' },
      { id: 'm-asset', label: '远程素材查看', route: '/mobile?tab=asset' }
    ]
  }
];

export function findGroup(route: string): NavGroup {
  const path = route.split('?')[0];
  return NAV.find((g) => path.startsWith(g.route)) || NAV[0];
}
