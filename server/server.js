/**
 * 个人工作站 - 数据同步服务器
 *
 * 功能：
 *   - 存储和同步备忘录、剪报、便签、播放列表数据
 *   - 简单 Token 认证
 *   - 数据存储为 JSON 文件（零依赖数据库）
 *
 * 部署：
 *   1. npm install
 *   2. 修改下方 AUTH_TOKEN 为你自己的密钥
 *   3. node server.js
 *   4. 前端设置中填入服务器地址和 Token
 */

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

// ============ 配置 ============
const PORT = process.env.PORT || 3456;
const AUTH_TOKEN = process.env.AUTH_TOKEN || 'my-secret-token-change-me';
const DATA_DIR = path.join(__dirname, 'data');
// ==============================

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// 确保数据目录存在
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// 数据文件路径
const dataFile = path.join(DATA_DIR, 'dashboard.json');

// 读取数据
function readData() {
  try {
    if (fs.existsSync(dataFile)) {
      return JSON.parse(fs.readFileSync(dataFile, 'utf-8'));
    }
  } catch (e) {
    console.error('读取数据失败:', e.message);
  }
  return { memos: [], scrapbook: [], notes: [], playlist: [], lastSync: null };
}

// 写入数据
function writeData(data) {
  data.lastSync = new Date().toISOString();
  fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf-8');
}

// 认证中间件
function auth(req, res, next) {
  const token = req.headers['authorization']?.replace('Bearer ', '');
  if (token !== AUTH_TOKEN) {
    return res.status(401).json({ error: '认证失败，Token 不正确' });
  }
  next();
}

// ============ API 路由 ============

// 健康检查（无需认证）
app.get('/api/ping', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// 拉取全部数据
app.get('/api/data', auth, (req, res) => {
  const data = readData();
  res.json(data);
});

// 推送全部数据（覆盖式同步）
app.put('/api/data', auth, (req, res) => {
  const { memos, scrapbook, notes, playlist } = req.body;
  const data = { memos: memos || [], scrapbook: scrapbook || [], notes: notes || [], playlist: playlist || [] };
  writeData(data);
  res.json({ success: true, lastSync: data.lastSync });
});

// 智能合并同步：客户端发送本地数据，服务器合并后返回
app.post('/api/sync', auth, (req, res) => {
  const local = req.body;
  const remote = readData();

  const merged = {
    memos: mergeByIdAndTime(remote.memos || [], local.memos || []),
    scrapbook: mergeByIdAndTime(remote.scrapbook || [], local.scrapbook || []),
    notes: mergeByIdAndTime(remote.notes || [], local.notes || []),
    playlist: mergeByIdAndTime(remote.playlist || [], local.playlist || []),
  };

  writeData(merged);
  res.json(merged);
});

// 按 id 合并，相同 id 取更新的版本
function mergeByIdAndTime(remote, local) {
  const map = new Map();
  for (const item of remote) {
    map.set(item.id, item);
  }
  for (const item of local) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      // 取 createdAt 或 updatedAt 更大的
      const localTime = item.updatedAt || item.createdAt || 0;
      const remoteTime = existing.updatedAt || existing.createdAt || 0;
      if (localTime >= remoteTime) {
        map.set(item.id, item);
      }
    }
  }
  return Array.from(map.values());
}

// 删除单条数据
app.delete('/api/data/:store/:id', auth, (req, res) => {
  const { store, id } = req.params;
  const data = readData();
  if (!data[store]) return res.status(400).json({ error: '无效的数据类型' });
  data[store] = data[store].filter(item => item.id !== id);
  writeData(data);
  res.json({ success: true });
});

// ============ 启动 ============
app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  ✦ 个人工作站同步服务器已启动');
  console.log(`  ➜ 地址: http://localhost:${PORT}`);
  console.log(`  ➜ Token: ${AUTH_TOKEN}`);
  console.log(`  ➜ 数据目录: ${DATA_DIR}`);
  console.log('');
  console.log('  在前端「设置 → 云同步」中填入以上地址和 Token 即可。');
  console.log('');
});
