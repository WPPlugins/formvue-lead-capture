/**
 * FormVue Divi 5 Visual Builder bundle (template).
 *
 * divi/build-divi.mjs replaces the metadata marker below with the generated
 * module metadata and writes the result to build/divi/formvue-divi-vb.js.
 * Runs inside the Visual Builder app window; all dependencies are Divi-provided
 * globals (see webpack externals in elegantthemes/d5-extension-example-modules),
 * so no bundler is needed.
 */
(function () {
  "use strict";

  var METADATA = {"inline":{"name":"formvue/inline","d4Shortcode":"","title":"FormVue Inline Button","titles":"FormVue Inline Buttons","moduleClassName":"formvue_inline_module","moduleOrderClassName":"formvue_inline_module","category":"module","attributes":{"module":{"type":"object","selector":"{{selector}}","settings":{"meta":{"adminLabel":{}}}},"fv":{"type":"object","settings":{"innerContent":{"groupType":"group-items","items":{"formId":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"formId","label":"Form ID","description":"Your FormVue form ID. Find it in the FormVue dashboard.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"locale":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"locale","label":"Locale","description":"Optional locale override, e.g. en-US.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"text":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"text","label":"Button Text","description":"Text shown on the call-to-action button.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"label":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"label","label":"Label Text","description":"Short label shown next to the button.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"size":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"size","label":"Size","description":"Button size.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"sm":{"label":"Small"},"md":{"label":"Medium"},"lg":{"label":"Large"}}}}},"width":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"width","label":"Width","description":"Button width.","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"auto":{"label":"Auto (fit content)"},"full":{"label":"Full Width"}}}}},"variant":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"variant","label":"Variant","description":"Visual style of the button.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"default":{"label":"Default"},"primary":{"label":"Primary"},"outline":{"label":"Outline"}}}}},"glass":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"glass","label":"Glass Effect","description":"Frosted glass button background.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/toggle"}},"borderRadius":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"borderRadius","label":"Border Radius","description":"Corner rounding in pixels.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/range","props":{"min":0,"max":30}}},"buttonColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"buttonColor","label":"Button Color","description":"Background color of the button.","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"buttonTextColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"buttonTextColor","label":"Button Text Color","description":"Text color of the button.","render":true,"priority":50,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"logoColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"logoColor","label":"Logo Background","description":"Background color behind the logo.","render":true,"priority":60,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"logoIconColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"logoIconColor","label":"Logo Icon Color","description":"Color of the logo icon.","render":true,"priority":70,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"labelColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"labelColor","label":"Label Color","description":"Color of the label text.","render":true,"priority":80,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"buttonBorder":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"buttonBorder","label":"Button Border","description":"CSS border shorthand, e.g. 1px solid #ccc.","render":true,"priority":90,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"inputBorder":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"inputBorder","label":"Input Border","description":"CSS border shorthand for the phone input.","render":true,"priority":100,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"mobileNewTab":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"mobileNewTab","label":"Mobile: Open in New Tab","description":"Where the mobile link opens.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"campaignId":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignId","label":"Campaign ID","description":"Attribution campaign ID.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"campaignSlug":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignSlug","label":"Campaign Slug","description":"Attribution campaign slug, e.g. auto.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmSource":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmSource","label":"UTM Source","description":"","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmMedium":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmMedium","label":"UTM Medium","description":"","render":true,"priority":50,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmCampaign":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmCampaign","label":"UTM Campaign","description":"","render":true,"priority":60,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmContent":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmContent","label":"UTM Content","description":"","render":true,"priority":70,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmTerm":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmTerm","label":"UTM Term","description":"","render":true,"priority":80,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"passQueryParams":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"passQueryParams","label":"Pass Page Query Params","description":"Forward the page's query parameters.","render":true,"priority":90,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"params":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"params","label":"Extra Params","description":"A query string that prefills the form, e.g. service_type=permanent_architectural_lighting&city=austin.","render":true,"priority":100,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}}}}}}},"settings":{"content":"auto","design":"auto","advanced":"auto","groups":{"contentConnection":{"panel":"content","priority":5,"groupName":"contentConnection","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Form"}}},"contentAttribution":{"panel":"content","priority":90,"groupName":"contentAttribution","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Attribution & Tracking"}}},"contentButton":{"panel":"content","priority":10,"groupName":"contentButton","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Button"}}},"designButton":{"panel":"design","priority":10,"groupName":"designButton","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Button Style"}}}}}},"modal":{"name":"formvue/modal","d4Shortcode":"","title":"FormVue Modal","titles":"FormVue Modals","moduleClassName":"formvue_modal_module","moduleOrderClassName":"formvue_modal_module","category":"module","attributes":{"module":{"type":"object","selector":"{{selector}}","settings":{"meta":{"adminLabel":{}}}},"fv":{"type":"object","settings":{"innerContent":{"groupType":"group-items","items":{"formId":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"formId","label":"Form ID","description":"Your FormVue form ID. Find it in the FormVue dashboard.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"embedId":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"embedId","label":"Embed Config ID","description":"Optional embed configuration ID.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"locale":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"locale","label":"Locale","description":"Optional locale override, e.g. en-US.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"text":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"text","label":"Button Text","description":"Text shown on the call-to-action button.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"label":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"label","label":"Label Text","description":"Short label shown next to the button.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"size":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"size","label":"Size","description":"Button size.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"sm":{"label":"Small"},"md":{"label":"Medium"},"lg":{"label":"Large"}}}}},"width":{"groupSlug":"contentButton","attrName":"fv.innerContent","subName":"width","label":"Width","description":"Button width.","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"auto":{"label":"Auto (fit content)"},"full":{"label":"Full Width"}}}}},"variant":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"variant","label":"Variant","description":"Visual style of the button.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"default":{"label":"Default"},"primary":{"label":"Primary"},"outline":{"label":"Outline"}}}}},"glass":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"glass","label":"Glass Effect","description":"Frosted glass button background.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/toggle"}},"borderRadius":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"borderRadius","label":"Border Radius","description":"Corner rounding in pixels.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/range","props":{"min":0,"max":30}}},"buttonColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"buttonColor","label":"Button Color","description":"Background color of the button.","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"buttonTextColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"buttonTextColor","label":"Button Text Color","description":"Text color of the button.","render":true,"priority":50,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"logoColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"logoColor","label":"Logo Background","description":"Background color behind the logo.","render":true,"priority":60,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"logoIconColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"logoIconColor","label":"Logo Icon Color","description":"Color of the logo icon.","render":true,"priority":70,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"labelColor":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"labelColor","label":"Label Color","description":"Color of the label text.","render":true,"priority":80,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/color-picker"}},"buttonBorder":{"groupSlug":"designButton","attrName":"fv.innerContent","subName":"buttonBorder","label":"Button Border","description":"CSS border shorthand, e.g. 1px solid #ccc.","render":true,"priority":90,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"mobileNewTab":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"mobileNewTab","label":"Mobile: Open in New Tab","description":"Where the mobile link opens.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"campaignId":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignId","label":"Campaign ID","description":"Attribution campaign ID.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"campaignSlug":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignSlug","label":"Campaign Slug","description":"Attribution campaign slug, e.g. auto.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmSource":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmSource","label":"UTM Source","description":"","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmMedium":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmMedium","label":"UTM Medium","description":"","render":true,"priority":50,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmCampaign":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmCampaign","label":"UTM Campaign","description":"","render":true,"priority":60,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmContent":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmContent","label":"UTM Content","description":"","render":true,"priority":70,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmTerm":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmTerm","label":"UTM Term","description":"","render":true,"priority":80,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"passQueryParams":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"passQueryParams","label":"Pass Page Query Params","description":"Forward the page's query parameters.","render":true,"priority":90,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"params":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"params","label":"Extra Params","description":"A query string that prefills the form, e.g. service_type=permanent_architectural_lighting&city=austin.","render":true,"priority":100,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}}}}}}},"settings":{"content":"auto","design":"auto","advanced":"auto","groups":{"contentConnection":{"panel":"content","priority":5,"groupName":"contentConnection","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Form"}}},"contentAttribution":{"panel":"content","priority":90,"groupName":"contentAttribution","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Attribution & Tracking"}}},"contentButton":{"panel":"content","priority":10,"groupName":"contentButton","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Button"}}},"designButton":{"panel":"design","priority":10,"groupName":"designButton","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Button Style"}}}}}},"contact":{"name":"formvue/contact","d4Shortcode":"","title":"FormVue Contact Form","titles":"FormVue Contact Forms","moduleClassName":"formvue_contact_module","moduleOrderClassName":"formvue_contact_module","category":"module","attributes":{"module":{"type":"object","selector":"{{selector}}","settings":{"meta":{"adminLabel":{}}}},"fv":{"type":"object","settings":{"innerContent":{"groupType":"group-items","items":{"formId":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"formId","label":"Form ID","description":"Your FormVue form ID. Find it in the FormVue dashboard.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"embedId":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"embedId","label":"Embed Config ID","description":"Optional embed configuration ID.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"locale":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"locale","label":"Locale","description":"Optional locale override, e.g. en-US.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"mobileNewTab":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"mobileNewTab","label":"Mobile: Open in New Tab","description":"Where the mobile link opens.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"campaignId":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignId","label":"Campaign ID","description":"Attribution campaign ID.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"campaignSlug":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignSlug","label":"Campaign Slug","description":"Attribution campaign slug, e.g. auto.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmSource":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmSource","label":"UTM Source","description":"","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmMedium":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmMedium","label":"UTM Medium","description":"","render":true,"priority":50,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmCampaign":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmCampaign","label":"UTM Campaign","description":"","render":true,"priority":60,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmContent":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmContent","label":"UTM Content","description":"","render":true,"priority":70,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmTerm":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmTerm","label":"UTM Term","description":"","render":true,"priority":80,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"passQueryParams":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"passQueryParams","label":"Pass Page Query Params","description":"Forward the page's query parameters.","render":true,"priority":90,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"params":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"params","label":"Extra Params","description":"A query string that prefills the form, e.g. service_type=permanent_architectural_lighting&city=austin.","render":true,"priority":100,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}}}}}}},"settings":{"content":"auto","design":"auto","advanced":"auto","groups":{"contentConnection":{"panel":"content","priority":5,"groupName":"contentConnection","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Form"}}},"contentAttribution":{"panel":"content","priority":90,"groupName":"contentAttribution","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Attribution & Tracking"}}}}}},"content":{"name":"formvue/content","d4Shortcode":"","title":"FormVue Content Coupon","titles":"FormVue Content Coupons","moduleClassName":"formvue_content_module","moduleOrderClassName":"formvue_content_module","category":"module","attributes":{"module":{"type":"object","selector":"{{selector}}","settings":{"meta":{"adminLabel":{}}}},"fv":{"type":"object","settings":{"innerContent":{"groupType":"group-items","items":{"formId":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"formId","label":"Form ID","description":"Your FormVue form ID. Find it in the FormVue dashboard.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"embedId":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"embedId","label":"Embed Config ID","description":"Optional embed configuration ID.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"locale":{"groupSlug":"contentConnection","attrName":"fv.innerContent","subName":"locale","label":"Locale","description":"Optional locale override, e.g. en-US.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"mobileNewTab":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"mobileNewTab","label":"Mobile: Open in New Tab","description":"Where the mobile link opens.","render":true,"priority":10,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"campaignId":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignId","label":"Campaign ID","description":"Attribution campaign ID.","render":true,"priority":20,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"campaignSlug":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"campaignSlug","label":"Campaign Slug","description":"Attribution campaign slug, e.g. auto.","render":true,"priority":30,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmSource":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmSource","label":"UTM Source","description":"","render":true,"priority":40,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmMedium":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmMedium","label":"UTM Medium","description":"","render":true,"priority":50,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmCampaign":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmCampaign","label":"UTM Campaign","description":"","render":true,"priority":60,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmContent":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmContent","label":"UTM Content","description":"","render":true,"priority":70,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"utmTerm":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"utmTerm","label":"UTM Term","description":"","render":true,"priority":80,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}},"passQueryParams":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"passQueryParams","label":"Pass Page Query Params","description":"Forward the page's query parameters.","render":true,"priority":90,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/select","props":{"options":{"":{"label":"SDK default"},"yes":{"label":"Yes"},"no":{"label":"No"}}}}},"params":{"groupSlug":"contentAttribution","attrName":"fv.innerContent","subName":"params","label":"Extra Params","description":"A query string that prefills the form, e.g. service_type=permanent_architectural_lighting&city=austin.","render":true,"priority":100,"features":{"hover":false,"sticky":false,"responsive":false,"dynamicContent":false},"component":{"type":"field","name":"divi/text"}}}}}}},"settings":{"content":"auto","design":"auto","advanced":"auto","groups":{"contentConnection":{"panel":"content","priority":5,"groupName":"contentConnection","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Form"}}},"contentAttribution":{"panel":"content","priority":90,"groupName":"contentAttribution","multiElements":true,"component":{"name":"divi/composite","props":{"groupLabel":"Attribution & Tracking"}}}}}}};

  // Divi's SDK base is derived from this script's own URL:
  // .../build/divi/formvue-divi-vb.js → .../build/sdk
  var scriptSrc = document.currentScript && document.currentScript.src ? document.currentScript.src : "";
  var SDK_BASE = scriptSrc.replace(/build\/divi\/[^/?#]+([?#].*)?$/, "build/sdk");

  // Mode → bundle file, window global, and init method (same map as the
  // Gutenberg blocks in blocks/shared/sdk.js).
  var MODES = {
    inline: { bundle: "formvue-inline.js", global: "FormVueInline", method: "button" },
    modal: { bundle: "formvue-modal.js", global: "FormVueModal", method: "button" },
    contact: { bundle: "formvue-contact.js", global: "FormVueContact", method: "render" },
    content: { bundle: "formvue-content.js", global: "FormVueContent", method: "render" },
  };

  var loaded = {};
  var pending = {};
  function loadSDK(mode) {
    var cfg = MODES[mode] || MODES.inline;
    if (window[cfg.global] || loaded[mode]) {
      loaded[mode] = true;
      return Promise.resolve();
    }
    if (pending[mode]) {
      return pending[mode];
    }
    pending[mode] = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = SDK_BASE + "/" + cfg.bundle;
      script.onload = function () {
        loaded[mode] = true;
        delete pending[mode];
        resolve();
      };
      script.onerror = function (err) {
        delete pending[mode];
        reject(err);
      };
      document.head.appendChild(script);
    });
    return pending[mode];
  }

  function triBool(value) {
    if (value === "" || value == null) return undefined;
    return ["1", "yes", "true", "on"].indexOf(String(value).toLowerCase()) !== -1;
  }

  // Build SDK options from the module's `fv` attribute values (camelCase
  // subNames). Mirrors blocks/shared/sdk.js, minus the global settings
  // fallback — window.fvlcDefaults is not injected into the builder app
  // window, so the preview reflects the module's own settings only.
  function buildOptions(mode, a) {
    // preview: true suppresses SDK tracking (impressions/submits) so builder
    // edit sessions never pollute production analytics.
    var options = { formId: a.formId || "preview", preview: true };

    if (mode !== "inline" && a.embedId) options.id = a.embedId;
    if (a.locale) options.locale = a.locale;

    var mnt = triBool(a.mobileNewTab);
    if (mnt !== undefined) options.mobileNewTab = mnt;

    var attribution = {};
    if (a.campaignId) attribution.campaignId = a.campaignId;
    if (a.campaignSlug) attribution.campaignSlug = a.campaignSlug;
    var utm = {};
    if (a.utmSource) utm.source = a.utmSource;
    if (a.utmMedium) utm.medium = a.utmMedium;
    if (a.utmCampaign) utm.campaign = a.utmCampaign;
    if (a.utmContent) utm.content = a.utmContent;
    if (a.utmTerm) utm.term = a.utmTerm;
    if (Object.keys(utm).length) attribution.utm = utm;
    var pqp = triBool(a.passQueryParams);
    if (pqp !== undefined) attribution.passQueryParams = pqp;
    if (Object.keys(attribution).length) options.attribution = attribution;

    if (mode === "inline" || mode === "modal") {
      if (a.text) options.text = a.text;
      if (a.label) options.label = a.label;
      if (a.size && a.size !== "md") options.size = a.size;
      if (a.width && a.width !== "auto") options.width = a.width;
      if (triBool(a.glass)) options.glass = true;
      var radius = parseInt(a.borderRadius, 10);
      if (!isNaN(radius) && radius !== 10) options.borderRadius = radius;
      if (a.variant && a.variant !== "default") options.variant = a.variant;
      if (a.buttonBorder) options.buttonBorder = a.buttonBorder;
      if (mode === "inline" && a.inputBorder) options.inputBorder = a.inputBorder;

      var colors = {};
      if (a.buttonColor) colors.button = a.buttonColor;
      if (a.buttonTextColor) colors.buttonText = a.buttonTextColor;
      if (a.logoColor) colors.logo = a.logoColor;
      if (a.logoIconColor) colors.logoIcon = a.logoIconColor;
      if (a.labelColor) colors.label = a.labelColor;
      if (Object.keys(colors).length) options.colors = colors;
    }

    return options;
  }

  function makeEdit(mode, React, ModuleContainer) {
    return function FormVueDiviEdit(props) {
      var previewRef = React.useRef(null);
      var fvAttr = props.attrs && props.attrs.fv && props.attrs.fv.innerContent && props.attrs.fv.innerContent.desktop
        ? props.attrs.fv.innerContent.desktop.value || {}
        : {};
      var options = buildOptions(mode, fvAttr);
      var optionsKey = JSON.stringify(options);
      var ready = !!fvAttr.formId;

      React.useEffect(function () {
        if (!ready || !previewRef.current) return;
        loadSDK(mode)
          .then(function () {
            var cfg = MODES[mode];
            var sdk = window[cfg.global];
            var host = previewRef.current;
            if (!sdk || !host) return;
            while (host.firstChild) {
              host.removeChild(host.firstChild);
            }
            var target = document.createElement("div");
            host.appendChild(target);
            sdk[cfg.method](target, JSON.parse(optionsKey));
          })
          .catch(function (err) {
            console.error("FormVue: Failed to load SDK in Visual Builder", err);
          });
      }, [optionsKey, ready]);

      var preview = ready
        ? React.createElement("div", { ref: previewRef, style: { pointerEvents: "none" } })
        : React.createElement(
            "div",
            {
              style: {
                padding: "20px",
                background: "#f0f0f0",
                borderRadius: "8px",
                textAlign: "center",
                color: "#666",
              },
            },
            "FormVue: enter a Form ID in the module's Form settings."
          );

      var inner = React.createElement(
        "div",
        { className: "formvue_module_host" },
        preview
      );

      if (!ModuleContainer) {
        return inner;
      }

      return React.createElement(
        ModuleContainer,
        {
          attrs: props.attrs,
          elements: props.elements,
          id: props.id,
          name: props.name,
        },
        inner
      );
    };
  }

  function register() {
    var divi = window.divi || {};
    var vendor = window.vendor || {};
    var React = vendor.React;
    var moduleLibrary = divi.moduleLibrary;
    var ModuleContainer = divi.module ? divi.module.ModuleContainer : null;

    if (!React || !moduleLibrary || typeof moduleLibrary.registerModule !== "function") {
      console.error("FormVue: Divi Visual Builder globals not found; modules not registered.");
      return;
    }

    Object.keys(METADATA).forEach(function (mode) {
      moduleLibrary.registerModule(METADATA[mode], {
        renderers: {
          edit: makeEdit(mode, React, ModuleContainer),
        },
      });
    });
  }

  var hooks = window.vendor && window.vendor.wp ? window.vendor.wp.hooks : null;
  if (hooks && typeof hooks.addAction === "function") {
    hooks.addAction("divi.moduleLibrary.registerModuleLibraryStore.after", "formvue", register);
  } else {
    console.error("FormVue: wp.hooks vendor global not found; Divi modules not registered.");
  }
})();
