const app = getApp()

Page({
  data: {
    record: null,
    pages: [],
    documentPath: '',
    showEditor: false,
    editForm: {
      date: '',
      hospital: '',
      type: ''
    }
  },

  onLoad(options) {
    const record = app.getRecord(options.id)
    const pages = record
      ? (Array.isArray(record.localPaths) && record.localPaths.length
        ? record.localPaths
        : (record.localPath ? [record.localPath] : []))
      : []
    this.setData({ record, pages, documentPath: record ? (record.documentPath || '') : '' })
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

  openOriginalDocument() {
    if (!this.data.documentPath || typeof wx.openDocument !== 'function') {
      wx.showToast({ title: '当前环境无法打开 PDF', icon: 'none' })
      return
    }
    wx.openDocument({
      filePath: this.data.documentPath,
      fileType: 'pdf',
      showMenu: false,
      fail: () => wx.showToast({ title: 'PDF 打开失败，请重试', icon: 'none' })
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
    const emptyValues = {
      date: '日期待补充',
      hospital: '机构待补充',
      type: '资料类型待补充'
    }
    ;['date', 'hospital', 'type'].forEach((field) => {
      const inputValue = editForm[field].trim()
      const value = inputValue || emptyValues[field]
      if (value !== record[field]) {
        if (!originalMetadata[field]) {
          originalMetadata[field] = record[field]
        }
        if (!originalMetadataSources[field]) {
          originalMetadataSources[field] = metadataSources[field] || { source: '初始来源待补充', locator: '无' }
        }
        patch[field] = value
        userSupplement[field] = true
        metadataSources[field] = {
          source: inputValue ? '用户补充' : '用户补充（已清空）',
          locator: inputValue ? '用户填写' : '用户主动清空'
        }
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
  },

  viewTagSource(event) {
    const { record } = this.data
    const index = Number(event.currentTarget.dataset.index)
    const tag = record && record.tags[index]
    if (!tag) {
      return
    }
    wx.showModal({
      title: '标签来源',
      content: `${tag.source}。定位说明：${tag.locator || '仅能回到当前原件，尚无页内定位。'}`,
      confirmText: '查看原件',
      cancelText: '关闭',
      confirmColor: '#365A32',
      success: (result) => {
        if (result.confirm && typeof wx.pageScrollTo === 'function') {
          wx.pageScrollTo({ selector: '#original-asset', duration: 160 })
        }
      }
    })
  }
})
