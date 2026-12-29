import api from './api';

const MAX_PAGE_SIZE = 100; // backend clamps `size` to 100 (see competition.controller.ts)
const MAX_PAGES = 20; // safety cap: up to 2000 competitions

export const CompetitionService = {
  /**
   * @param {{page?:number, size?:number, q?:string, category?:string, tab?:string, status?:string}} params
   * @returns {Promise<{data:Array, paging:{page:number,size:number,total:number}}>}
   */
  getAll: async (params = {}) => {
    const response = await api.get('/competitions', { params: { page: 1, size: 20, ...params } });
    return response.data.data;
  },

  getById: async (id) => {
    const response = await api.get(`/competitions/${id}`);
    return response.data.data;
  },

  create: async (payload) => {
    const response = await api.post('/competitions', payload);
    return response.data.data;
  },

  remove: async (id) => {
    const response = await api.delete(`/competitions/${id}`);
    return response.data.data;
  },

  /** Fetch every matching competition across pages (e.g. for Calendar / Admin Queue). */
  getAllUnpaged: async (params = {}) => {
    let page = 1;
    let all = [];
    while (page <= MAX_PAGES) {
      const response = await api.get('/competitions', { params: { ...params, page, size: MAX_PAGE_SIZE } });
      const { data, paging } = response.data.data;
      all = all.concat(data ?? []);
      if (all.length >= (paging?.total ?? 0) || !data || data.length === 0) break;
      page += 1;
    }
    return all;
  },

  /** Ambil daftar lomba kiriman user yang sedang login langsung dari endpoint dedicated GET /competitions/mine. */
  getMine: async (params = {}) => {
    const response = await api.get('/competitions/mine', { params: { page: 1, size: 100, ...params } });
    return response.data.data?.data ?? [];
  },

  approve: async (id) => {
    const response = await api.patch(`/competitions/${id}/approve`);
    return response.data.data;
  },

  reject: async (id, rejectionReason) => {
    const response = await api.patch(`/competitions/${id}/reject`, { rejectionReason });
    return response.data.data;
  },

  getAudit: async (params = {}) => {
    const response = await api.get('/competitions/audit', { params: { page: 1, size: 30, ...params } });
    return response.data.data;
  },

  getStats: async () => {
    const response = await api.get('/competitions/stats');
    return response.data.data;
  },
};
