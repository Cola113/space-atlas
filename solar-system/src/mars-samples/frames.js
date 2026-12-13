// PIA25736 natural-colour mosaic pixels (not ground coordinates). Confirmed
// on the unlabelled 29705 × 20033 frame after registering JPL's Figure A.
// crop is the width of the square loupe in *original* pixels; each differs.
export const frame = {left:3000,top:0,width:25200,height:16200};
export const field=s=>s.name==='Amalik Witness'?{width:2048,height:1536}:{width:1280,height:960};
// Mastcam-Z camera distance intervals from JPL PIA25736, not reconstructed
// depth or a measurement inferred from the apparent size of the tube.
export const distance=s=>s.number===10?'约 3 米':s.number>=8?'约 20 米':
  s.number<=2?'约 60 米':'约 35 到 50 米';
export const portraits = {
  Malay:           {x:24951,y:3148, crop:66,   title:'第一支落地的管子', story:'毅力号在同一处岩石上钻了两次。一份留在车上，这一份放在地上当备份。'},
  Mageik:          {x:23189,y:3132, crop:62,   title:'一层层的石头', story:'这里以前是河流入湖的地方。细小的泥沙慢慢堆起来，留下了一层层的岩石。'},
  'Crosswind Lake':{x:21503,y:3230, crop:84,   title:'风吹来的沙粒', story:'这次钻头对准了风吹起的沙堆。管里装着松散的沙粒和碎石，不是一整块石头。'},
  Roubion:         {x:21977,y:3318, crop:40,   title:'一管火星空气', story:'毅力号第一次钻岩石，石头碎了。管里装的是空气，金黄的是管底。'},
  Coulettes:       {x:19506,y:3291, crop:84,   title:'岩浆留下的石头', story:'炽热的岩浆冷下来，变成坚硬的岩石。放大管里的石头，找找深浅不一的小颗粒。'},
  Montdenier:      {x:19181,y:3402, crop:60,   title:'终于钻出一块石头', story:'上次只收到了空气。这次换了一块岩石，毅力号第一次成功钻出并封好了一小截石柱。'},
  Bearwallow:      {x:16926,y:3301, crop:74,   title:'藏在石头里的细泥', story:'这块石头来自古老的河口。泥沙的颗粒很细，挤在一起，连放大看都不容易分清。'},
  Skyland:         {x:11886,y:3732, crop:158,  title:'沙粒变成了石头', story:'河水带来的沙粒沉下来，后来变成了石头。放大看看，还能认出一颗颗沙粒吗？'},
  Atsah:           {x:8118, y:3760, crop:164,  title:'石头也有双胞胎', story:'同一块大石头里，毅力号钻出了两根小石柱。它带走一根，把另一根留在了这里。'},
  'Amalik Witness':{x:8055, y:10653,crop:1080, title:'专门找杂质的管子', story:'这支管子不收石头。里面的材料能粘住杂质，帮科学家分清哪些东西可能是从地球带来的。'},
};
