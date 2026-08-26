App({
  globalData: {
    // 新安装保持空资料库；虚构示例只在用户明确选择后加入本次会话。
    records: [],
    draft: null,
    localCheck: null,
    materialSelection: []
  },

  addRecord(record) {
    this.globalData.records = [record, ...this.globalData.records]
  },

  getRecord(id) {
    return this.globalData.records.find((record) => record.id === id)
  },

  removeRecord(id) {
    this.globalData.records = this.globalData.records.filter((record) => record.id !== id)
  },

  updateRecord(id, patch) {
    this.globalData.records = this.globalData.records.map((record) => (
      record.id === id ? { ...record, ...patch } : record
    ))
    return this.getRecord(id)
  }
})
