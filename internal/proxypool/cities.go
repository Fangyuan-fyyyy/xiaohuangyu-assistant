package proxypool

import "strings"

// CityLocation 对应闲鱼商品发布接口所需的省市区与中心经纬度代码。
type CityLocation struct {
	Province   string
	City       string
	Area       string
	DivisionID string
	Longitude  float64
	Latitude   float64
}

var presetCities = []struct {
	key string
	loc CityLocation
}{
	{key: "上海", loc: CityLocation{Province: "上海", City: "上海", Area: "徐汇区", DivisionID: "310104", Longitude: 121.436525, Latitude: 31.188523}},
	{key: "广州", loc: CityLocation{Province: "广东", City: "广州", Area: "天河区", DivisionID: "440106", Longitude: 113.361200, Latitude: 23.124680}},
	{key: "深圳", loc: CityLocation{Province: "广东", City: "深圳", Area: "南山区", DivisionID: "440305", Longitude: 113.930410, Latitude: 22.533320}},
	{key: "北京", loc: CityLocation{Province: "北京", City: "北京", Area: "朝阳区", DivisionID: "110105", Longitude: 116.443108, Latitude: 39.921470}},
	{key: "杭州", loc: CityLocation{Province: "浙江", City: "杭州", Area: "西湖区", DivisionID: "330106", Longitude: 120.129790, Latitude: 30.259490}},
	{key: "成都", loc: CityLocation{Province: "四川", City: "成都", Area: "武侯区", DivisionID: "510107", Longitude: 104.043030, Latitude: 30.642350}},
	{key: "重庆", loc: CityLocation{Province: "重庆", City: "重庆", Area: "渝北区", DivisionID: "500112", Longitude: 106.631190, Latitude: 29.718140}},
	{key: "武汉", loc: CityLocation{Province: "湖北", City: "武汉", Area: "武昌区", DivisionID: "420106", Longitude: 114.315890, Latitude: 30.553890}},
	{key: "南京", loc: CityLocation{Province: "江苏", City: "南京", Area: "鼓楼区", DivisionID: "320106", Longitude: 118.769790, Latitude: 32.066320}},
	{key: "苏州", loc: CityLocation{Province: "江苏", City: "苏州", Area: "姑苏区", DivisionID: "320508", Longitude: 120.617420, Latitude: 31.335040}},
	{key: "长沙", loc: CityLocation{Province: "湖南", City: "长沙", Area: "岳麓区", DivisionID: "430104", Longitude: 112.931330, Latitude: 28.228210}},
	{key: "郑州", loc: CityLocation{Province: "河南", City: "郑州", Area: "金水区", DivisionID: "410105", Longitude: 113.660570, Latitude: 34.800270}},
	{key: "西安", loc: CityLocation{Province: "陕西", City: "西安", Area: "雁塔区", DivisionID: "610113", Longitude: 108.948780, Latitude: 34.222590}},
	{key: "天津", loc: CityLocation{Province: "天津", City: "天津", Area: "南开区", DivisionID: "120104", Longitude: 117.150740, Latitude: 39.138210}},
	{key: "宁波", loc: CityLocation{Province: "浙江", City: "宁波", Area: "鄞州区", DivisionID: "330212", Longitude: 121.547550, Latitude: 29.816140}},
	{key: "东莞", loc: CityLocation{Province: "广东", City: "东莞", Area: "东莞市", DivisionID: "441900", Longitude: 113.751790, Latitude: 23.020670}},
	{key: "佛山", loc: CityLocation{Province: "广东", City: "佛山", Area: "禅城区", DivisionID: "440604", Longitude: 113.122800, Latitude: 23.009470}},
	{key: "厦门", loc: CityLocation{Province: "福建", City: "厦门", Area: "思明区", DivisionID: "350203", Longitude: 118.082330, Latitude: 24.445430}},
	{key: "福州", loc: CityLocation{Province: "福建", City: "福州", Area: "鼓楼区", DivisionID: "350102", Longitude: 119.303950, Latitude: 26.081950}},
	{key: "合肥", loc: CityLocation{Province: "安徽", City: "合肥", Area: "蜀山区", DivisionID: "340104", Longitude: 117.261040, Latitude: 31.851170}},
	{key: "青岛", loc: CityLocation{Province: "山东", City: "青岛", Area: "市南区", DivisionID: "370202", Longitude: 120.387730, Latitude: 36.066710}},
	{key: "济南", loc: CityLocation{Province: "山东", City: "济南", Area: "历下区", DivisionID: "370102", Longitude: 117.076800, Latitude: 36.666410}},
}

// ResolveCityLocation 根据城市名或归属地描述匹配闲鱼标准发货地代码。
func ResolveCityLocation(cityOrLocation string) (CityLocation, bool) {
	s := strings.TrimSpace(cityOrLocation)
	if s == "" {
		return CityLocation{}, false
	}
	for _, item := range presetCities {
		if strings.Contains(s, item.key) {
			return item.loc, true
		}
	}
	return CityLocation{}, false
}

// InferCityName 从探测到的归属地文本（如“中国 上海”）提取标准城市简称。
func InferCityName(location string) string {
	loc, ok := ResolveCityLocation(location)
	if ok {
		return loc.City
	}
	return ""
}
