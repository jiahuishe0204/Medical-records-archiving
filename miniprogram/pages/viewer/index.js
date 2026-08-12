const app = getApp()

Page({
  data: {
    record: null,
    showEditor: false,
    editForm: {
      date: '',
      hospital: '',
      type: ''
    }
  },

  onLoad(options) {
    this.setData({ record: app.getRecord(options.id) })
  },

  onShow() {
    if (!this.data.record) {
      wx.showToast({ title: '未找到资料', icon: 'none' })
    }
  },

  confirmDelete() {
    const { record } = this.data
    if (!record) {
      return
    }

    wx.showModal({
      title: '删除这份资料？',
      content: '只删除当前这份原件及其资料信息，不会删除其他资料。删除后在当前原型中无法恢复。',
      confirmText: '确认删除',
      cancelText: '保留资料',
      confirmColor: '#365A32',
      success: (result) => {
        if (!result.confirm) {
          return
        }
        app.removeRecord(record.id)
        wx.showToast({ title: '已删除资料', icon: 'success' })
        setTimeout(() => wx.navigateBack(), 350)
      }
    })
  },

  openEditor() {
    const { record } = this.data
    if (!record) {
      return
    }
    this.setData({
      showEditor: true,
      editForm: {
        date: record.date === '日期待补充' ? '' : record.date,
        hospital: record.hospital === '机构待补充' ? '' : record.hospital,
        type: record.type === '资料类型待补充' ? '' : record.type
      }
    })
  },

  closeEditor() {
    this.setData({ showEditor: false })
  },

  inputEdit(event) {
    const field = event.currentTarget.dataset.field
    this.setData({ [`editForm.${field}`]: event.detail.value })
  },

  saveEdit() {
    const { record, editForm } = this.data
    if (!record) {
      return
    }
    const userSupplement = { ...(record.userSupplement || {}) }
    const originalMetadata = { ...(record.originalMetadata || {}) }
    const metadataSources = { ...(record.metadataSources || {}) }
    const originalMetadataSources = { ...(record.originalMetadataSources || {}) }
    const patch = {}
    ;['date', 'hospital', 'type'].forEach((field) => {
      const value = editForm[field].trim()
      if (value) {
        if (!originalMetadata[field]) {
          originalMetadata[field] = record[field]
        }
        if (!originalMetadataSources[field]) {
          originalMetadataSources[field] = metadataSources[field] || { source: '初始来源待补充', locator: '无' }
        }
        patch[field] = value
        userSupplement[field] = true
        metadataSources[field] = { source: '用户补充', locator: '用户填写' }
      }
    })
    const updatedRecord = app.updateRecord(record.id, {
      ...patch,
      originalMetadata,
      metadataSources,
      originalMetadataSources,
      userSupplement
    })
    this.setData({ record: updatedRecord, showEditor: false })
    wx.showToast({ title: '已保存补充信息', icon: 'success' })
  },

  clearSupplement() {
    this.restoreSupplement()
  },

  restoreField(event) {
    this.restoreSupplement(event.currentTarget.dataset.field)
  },

  restoreSupplement(targetField) {
    const { record } = this.data
    if (!record) {
      return
    }
    const originalMetadata = record.originalMetadata || {}
    const metadataSources = { ...(record.metadataSources || {}) }
    const originalMetadataSources = record.originalMetadataSources || {}
    const patch = {}
    const fields = targetField ? [targetField] : ['date', 'hospital', 'type']
    fields.forEach((field) => {
      if (record.userSupplement && record.userSupplement[field] && originalMetadata[field]) {
        patch[field] = originalMetadata[field]
        metadataSources[field] = originalMetadataSources[field] || { source: '初始来源待补充', locator: '无' }
      }
    })
    const userSupplement = { ...(record.userSupplement || {}) }
    fields.forEach((field) => {
      userSupplement[field] = false
    })
    const updatedRecord = app.updateRecord(record.id, { ...patch, metadataSources, userSupplement })
    this.setData({ record: updatedRecord })
    wx.showToast({ title: targetField ? '已恢复此项初始值' : '已恢复全部初始值', icon: 'success' })
  },

  confirmRemoveTag(event) {
    const { record } = this.data
    const index = Number(event.currentTarget.dataset.index)
    const tag = record && record.tags[index]
    if (!tag) {
      return
    }
    wx.showModal({
      title: '移除此标签？',
      content: `将移除“${tag.name}”这个分类标签，不会删除原件或资料信息。`,
      confirmText: '移除标签',
      cancelText: '保留标签',
      confirmColor: '#365A32',
      success: (result) => {
        if (!result.confirm) {
          return
        }
        const tags = record.tags.filter((_, tagIndex) => tagIndex !== index)
        const updatedRecord = app.updateRecord(record.id, { tags })
        this.setData({ record: updatedRecord })
        wx.showToast({ title: '已移除分类标签', icon: 'success' })
      }
    })
  }
})
