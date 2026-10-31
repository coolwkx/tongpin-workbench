'use strict';
const PROVIDERS={
  deepseek:{name:'DeepSeek',base:'https://api.deepseek.com',model:'deepseek-flash',models:['deepseek-flash','deepseek-v4-pro'],console:'https://platform.deepseek.com/',docs:'https://api-docs.deepseek.com/',note:'使用 DeepSeek 开放平台 API Key；与客户端登录分开配置。'},
  qwen:{name:'千问',base:'https://dashscope.aliyuncs.com/compatible-mode/v1',model:'qwen-plus',models:['qwen-plus','qwen3.8-max'],console:'https://bailian.console.aliyun.com/',docs:'https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope',note:'Base URL、地域、业务空间与 Key 必须匹配。可填百炼兼容地址或你提供的自定义接口。'},
  openai:{name:'OpenAI / 兼容接口',base:'https://api.openai.com/v1',model:'gpt-4o',models:['gpt-4o'],console:'https://platform.openai.com/',docs:'https://developers.openai.com/api/reference/resources/chat',note:'支持自定义 OpenAI 兼容接口。'},
  anthropic:{name:'Anthropic',base:'https://api.anthropic.com/v1',model:'',models:[],console:'https://console.anthropic.com/',docs:'https://platform.claude.com/docs/en/api/messages',note:'使用 Anthropic Messages 接口。请填写账号可访问的实际模型 ID。'}
};
module.exports={PROVIDERS,PROVIDER_IDS:Object.keys(PROVIDERS)};
