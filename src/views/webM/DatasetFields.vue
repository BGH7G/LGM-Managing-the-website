<script setup>
const form = defineModel({ required: true })
const types = ['宏基因组', '转录组', '代谢组', '扩增子组', '多组学', '其他']
const fields = [
  ['species', '研究物种', '如 湖羊'],
  ['tissue', '采样部位', '如 瘤胃上皮'],
  ['platform', '测序平台', '如 Illumina NovaSeq 6000'],
  ['source', '数据来源 / 登录号', '如 NCBI BioProject'],
]
</script>
<template>
  <div class="dataset-fields">
    <section>
      <h3>数据集概况</h3>
      <div class="field-grid">
        <label class="wide">数据集名称 <b>*</b>
          <input v-model="form.title" required maxlength="150" placeholder="如 湖羊瘤胃上皮发育转录组" />
        </label>
        <div>
          <label for="dataset-category">组学分类</label>
          <v-combobox id="dataset-category" v-model="form.category" class="mt-1" variant="outlined" density="compact" hide-details
            placeholder="选择或输入分类" :items="types" />
        </div>
      </div>
    </section>
    <section>
      <h3>样本与测序</h3>
      <div class="field-grid">
        <label v-for="[key, title, example] in fields" :key="key" :class="{ wide: key === 'source' }">{{ title }}
          <input v-model="form[key]" maxlength="255" :placeholder="example" />
        </label>
        <label>样本数量
          <input v-model="form.samples" type="number" min="0" max="4294967295" placeholder="导入后以样本清单为准" />
        </label>
      </div>
    </section>
    <section>
      <h3>项目与引用</h3>
      <div class="field-grid pairs">
        <label>项目地址<input v-model="form.projectUrl" type="url" placeholder="https://" maxlength="1500" /></label>
        <label>关联论文<input v-model="form.paperUrl" type="url" placeholder="https://doi.org/…" maxlength="1500" /></label>
        <label>数据集简介<textarea v-model="form.description" placeholder="概述研究目的、采样设计与数据内容" rows="3" maxlength="4000" /></label>
        <label>推荐引用格式<textarea v-model="form.citation" placeholder="作者、数据集名称、年份与 DOI" rows="3" maxlength="4000" /></label>
      </div>
    </section>
  </div>
</template>
<style scoped>
.dataset-fields { container-type: inline-size; }
section + section { margin-top: 18px; }
h3 { display:flex; align-items:center; gap:12px; margin-bottom:9px; font-size:15px; font-weight:700; }
h3::after { content:""; height:1px; flex:1; background:rgba(var(--v-theme-on-surface),.12); }
.field-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px 16px; }
.wide { grid-column:span 2; }
.pairs { grid-template-columns:repeat(2,minmax(0,1fr)); }
label { display:block; font-size:14px; font-weight:500; line-height:21px; }
b { color:rgb(var(--v-theme-error)); }
input, textarea { display:block; width:100%; font:inherit; font-weight:400; margin-top:4px; padding:8px 11px; border:1px solid rgba(var(--v-theme-on-surface),.25); border-radius:6px; background:rgb(var(--v-theme-surface)); color:inherit; }
input { height:40px; }
textarea { resize:vertical; }
input::placeholder,textarea::placeholder { color:rgba(var(--v-theme-on-surface),.57); }
input:hover,textarea:hover { border-color:rgba(var(--v-theme-on-surface),.55); }
input:focus,textarea:focus { outline:0; border-color:rgb(var(--v-theme-primary)); box-shadow:0 0 0 3px rgba(var(--v-theme-primary),.1); }
:deep(.v-field) { border-radius:6px; font-size:14px; }
:deep(.v-field__outline) { --v-field-border-opacity:.25; }
@container (max-width:620px) {
  .field-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .wide { grid-column:span 1; }
  .field-grid:not(.pairs) > :first-child { grid-column:1/-1; }
}
@container (max-width:440px) { .field-grid { grid-template-columns:1fr; } }
</style>
