#import <Cocoa/Cocoa.h>
#import <CoreLocation/CoreLocation.h>
@interface Locator:NSObject<CLLocationManagerDelegate>
@property(strong) CLLocationManager *manager;
@property(strong) CLGeocoder *geocoder;
@end
@implementation Locator
- (void)locationManager:(CLLocationManager*)manager didFailWithError:(NSError*)error {
 if(error.code!=kCLErrorLocationUnknown) exit(1);
}
- (void)locationManager:(CLLocationManager*)manager didUpdateLocations:(NSArray<CLLocation*>*)locations {
 CLLocation *p=locations.lastObject;
 if(p.horizontalAccuracy<0 || p.horizontalAccuracy>30000 || fabs(p.timestamp.timeIntervalSinceNow)>600) return;
 [manager stopUpdatingLocation];
 CLLocationDegrees lat=round(p.coordinate.latitude*20)/20,lon=round(p.coordinate.longitude*20)/20;
 void (^save)(NSString*)=^(NSString *name) {
    NSDictionary *data=@{@"lat":@(lat),@"lon":@(lon),@"name":name?:@"Mac 附近",@"at":@([[NSDate date] timeIntervalSince1970])};
    NSString *path=[[[NSBundle mainBundle].bundlePath stringByDeletingLastPathComponent] stringByAppendingPathComponent:@".runtime/location.json"];
    NSData *json=[NSJSONSerialization dataWithJSONObject:data options:0 error:nil];
    exit([json writeToFile:path atomically:YES]?0:1);
 };
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,6*NSEC_PER_SEC),dispatch_get_main_queue(),^{save(nil);});
 self.geocoder=[CLGeocoder new];
 [self.geocoder reverseGeocodeLocation:[[CLLocation alloc] initWithLatitude:lat longitude:lon] preferredLocale:[NSLocale localeWithLocaleIdentifier:@"zh_CN"] completionHandler:^(NSArray<CLPlacemark*>* places,NSError*err){
  CLPlacemark *place=places.firstObject;
  save(place.locality?:place.administrativeArea);
 }];
}
@end
int main(){@autoreleasepool{
 [NSApplication sharedApplication];
 Locator *locator=[Locator new];locator.manager=[CLLocationManager new];
 locator.manager.delegate=locator;locator.manager.desiredAccuracy=kCLLocationAccuracyKilometer;
 [locator.manager requestWhenInUseAuthorization];
 [locator.manager startUpdatingLocation];
 [[NSRunLoop mainRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:90]];
 [locator.manager stopUpdatingLocation];
 return 1;
}}
