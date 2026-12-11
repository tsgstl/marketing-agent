const state = { token: new URLSearchParams(location.search).get('token') || localStorage.getItem('sa-token') || '', base: '' }
const $ = (id) => document.getElementById(id)
const api = async (path, options = {}) => {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}`, ...(options.headers || {}) }
  })
  if (!response.ok) throw new Error(await response.text())
  return response.json()
}

function connect() {
  state.token = $('tokenInput').value.trim() || state.token
  if (!state.token) return alert('请输入配对令牌')
  localStorage.setItem('sa-token', state.token)
  $('pair').classList.add('hidden')
  $('console').classList.remove('hidden')
  $('status').textContent = 'LAN CONNECTED'
  void refresh()
}

async function refresh() {
  const [status, materials, plans, tasks, assets, templates] = await Promise.all([
    api('/status'), api('/materials'), api('/plans'), api('/tasks'), api('/assets'), api('/templates')
  ])
  $('statMaterials').textContent = materials.length
  $('statPlans').textContent = plans.length
  $('statAssets').textContent = assets.length
  $('statTemplates').textContent = templates.length
  $('gatewayInfo').textContent = JSON.stringify(status, null, 2)
  $('materialList').innerHTML = materials.map((item) => `<div class="list-item"><b>${item.name}</b><small>${item.category} · ${item.type}</small></div>`).join('') || '<div class="list-item">暂无素材</div>'
  $('planList').innerHTML = plans.map((plan) => {
    const planTasks = tasks.filter((task) => task.planId === plan.id)
    return `<div class="list-item"><b>${plan.name}</b><small>${plan.goal}</small>${planTasks.map((task) => `<small>· ${task.title} [${task.status}]</small>`).join('')}</div>`
  }).join('') || '<div class="list-item">暂无计划</div>'
  $('assetList').innerHTML = assets.map((asset) => `<div class="list-item"><b>${asset.title}</b><small>${asset.kind} · ${asset.createdAt}</small><button onclick="exportAsset('${asset.id}','pdf')">导出PDF</button></div>`).join('') || '<div class="list-item">暂无内容</div>'
}

async function exportAsset(id, format) {
  const result = await api(`/assets/${id}/export`, { method: 'POST', body: JSON.stringify({ format }) })
  alert(`已导出：${result.filePath}`)
}
window.exportAsset = exportAsset

$('connectBtn').onclick = connect
if (state.token) { $('tokenInput').value = state.token; connect() }

document.querySelectorAll('nav button').forEach((button) => {
  button.onclick = () => {
    document.querySelectorAll('nav button').forEach((item) => item.classList.remove('active'))
    document.querySelectorAll('.tab').forEach((item) => item.classList.remove('active'))
    button.classList.add('active')
    document.querySelector(`[data-panel="${button.dataset.tab}"]`).classList.add('active')
  }
})

$('uploadBtn').onclick = async () => {
  const file = $('materialFile').files[0]
  if (!file) return alert('请选择文件')
  const form = new FormData()
  form.append('file', file)
  form.append('category', $('materialCategory').value)
  const response = await fetch('/api/materials', { method: 'POST', headers: { Authorization: `Bearer ${state.token}` }, body: form })
  if (!response.ok) return alert(await response.text())
  await refresh()
}

$('createPlanBtn').onclick = async () => {
  const plan = await api('/plans', { method: 'POST', body: JSON.stringify({ name: $('planName').value, goal: $('planGoal').value }) })
  await api(`/plans/${plan.id}/generate`, { method: 'PUT', body: JSON.stringify({ status: 'ready' }) })
  await refresh()
  alert('计划已创建')
}

$('generateBtn').onclick = async () => {
  await api('/content/generate', { method: 'POST', body: JSON.stringify({ kind: $('contentKind').value, title: $('contentTitle').value, payload: $('contentPrompt').value }) })
  await refresh()
  alert('内容已生成')
}

$('assistantBtn').onclick = async () => {
  const result = await api('/assistant', { method: 'POST', body: JSON.stringify({ text: $('assistantInput').value }) })
  $('assistantResult').textContent = JSON.stringify(result, null, 2)
}

const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
const socket = new WebSocket(`${protocol}://${location.host}/ws?token=${encodeURIComponent(state.token)}`)
socket.onmessage = (event) => {
  const message = JSON.parse(event.data)
  if (message.channel === 'connected') return
  $('status').textContent = 'EVENT · ' + message.channel
  void refresh()
}

