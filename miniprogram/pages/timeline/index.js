const app = getApp()

Page({
  data: {
    records: [],
    currentId: '',
    scrollIntoView: '',
    tags: [],
    activeTag: ''
  },

  onShow() {
    const allRecords = [...app.globalData.records].sort(this.sortByDate)
    const tags = [...new Set(allRecords.flatMap((record) => record.tags.map((tag) => tag.name)))]
    const records = this.filterRecords(allRecords, this.data.activeTag)
    const currentId = records.some((record) => record.id === this.data.currentId)
      ? this.data.currentId
      : (records[0] ? records[0].id : '')
    this.setData({
      records,
      tags,
      currentId,
      scrollIntoView: currentId ? `record-${currentId}` : ''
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
      currentId: records[0] ? records[0].id : '',
      scrollIntoView: records[0] ? `record-${records[0].id}` : ''
    })
  },

  selectRecord(event) {
    const currentId = event.currentTarget.dataset.id
    this.setData({ currentId, scrollIntoView: `record-${currentId}` })
  },

  onTimelineScroll() {
    if (this._scrollFrame || !this.data.records.length) {
      return
    }
    this._scrollFrame = setTimeout(() => {
      this._scrollFrame = null
      if (typeof this.createSelectorQuery !== 'function') {
        return
      }
      const query = this.createSelectorQuery()
      query.select('.timeline').boundingClientRect()
      query.selectAll('.timeline-item').boundingClientRect()
      query.exec((result) => {
        const viewport = result && result[0]
        const items = result && result[1]
        if (!viewport || !items || !items.length) {
          return
        }
        const viewportCenter = viewport.top + viewport.height / 2
        const closest = items.reduce((current, item) => {
          const distance = Math.abs(item.top + item.height / 2 - viewportCenter)
          return !current || distance < current.distance ? { item, distance } : current
        }, null)
        const itemId = closest && closest.item && closest.item.id
        const currentId = itemId ? itemId.replace(/^record-/, '') : ''
        if (currentId && currentId !== this.data.currentId) {
          this.setData({ currentId, scrollIntoView: '' })
        }
      })
    }, 48)
  },

  onUnload() {
    if (this._scrollFrame) {
      clearTimeout(this._scrollFrame)
      this._scrollFrame = null
    }
  },

  openRecord(event) {
    wx.navigateTo({ url: `/pages/viewer/index?id=${event.currentTarget.dataset.id}` })
  }
})
