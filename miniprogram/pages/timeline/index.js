const app = getApp()

Page({
  data: {
    records: [],
    currentId: '',
    tags: [],
    activeTag: ''
  },

  onShow() {
    const allRecords = [...app.globalData.records].sort(this.sortByDate)
    const tags = [...new Set(allRecords.flatMap((record) => record.tags.map((tag) => tag.name)))]
    const records = this.filterRecords(allRecords, this.data.activeTag)
    this.setData({
      records,
      tags,
      currentId: records.some((record) => record.id === this.data.currentId)
        ? this.data.currentId
        : (records[0] ? records[0].id : '')
    })
  },

  sortByDate(left, right) {
    const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    const leftKnown = isDate(left.date)
    const rightKnown = isDate(right.date)
    if (leftKnown && rightKnown) {
      return right.date.localeCompare(left.date)
    }
    if (leftKnown) {
      return -1
    }
    if (rightKnown) {
      return 1
    }
    return 0
  },

  filterRecords(records, tagName) {
    return tagName
      ? records.filter((record) => record.tags.some((tag) => tag.name === tagName))
      : records
  },

  selectTag(event) {
    const activeTag = event.currentTarget.dataset.tag || ''
    const records = this.filterRecords([...app.globalData.records].sort(this.sortByDate), activeTag)
    this.setData({
      activeTag,
      records,
      currentId: records[0] ? records[0].id : ''
    })
  },

  selectRecord(event) {
    this.setData({ currentId: event.currentTarget.dataset.id })
  },

  openRecord(event) {
    wx.navigateTo({ url: `/pages/viewer/index?id=${event.currentTarget.dataset.id}` })
  }
})
