// Downloadash offline inference helper. One private job directory per invocation.
// Raw stereo float32 on disk, bounded overlap-add in memory. C++17, ONNX Runtime C ABI.
#ifdef _WIN32
#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#else
#include <dlfcn.h>
#endif
#include <onnxruntime_c_api.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <complex>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>

using namespace std;
namespace fs=std::filesystem;
using Vec=vector<float>;
using Z=complex<float>;
using Spec=vector<Z>;
using Shape=vector<int64_t>;
static constexpr double pi=3.14159265358979323846;
static const OrtApi* api;
static void check(OrtStatus* s){
    if(!s)return;
    string err=api->GetErrorMessage(s);
    api->ReleaseStatus(s);
    throw runtime_error(err);
}
static void runtime(const fs::path& dir){
    if(!dir.is_absolute())throw runtime_error("runtime");
#ifdef _WIN32
    SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32|LOAD_LIBRARY_SEARCH_USER_DIRS);
    AddDllDirectory(dir.c_str());
    auto lib=LoadLibraryExW((dir/L"onnxruntime.dll").c_str(),nullptr,LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR|LOAD_LIBRARY_SEARCH_DEFAULT_DIRS);
    auto entry=lib?reinterpret_cast<decltype(&OrtGetApiBase)>(GetProcAddress(lib,"OrtGetApiBase")):nullptr;
#else
    auto lib=dlopen((dir/"libonnxruntime.dylib").c_str(),RTLD_LOCAL|RTLD_NOW);
    auto entry=lib?reinterpret_cast<decltype(&OrtGetApiBase)>(dlsym(lib,"OrtGetApiBase")):nullptr;
#endif
    if(!entry||!(api=entry()->GetApi(ORT_API_VERSION)))throw runtime_error("runtime");
}
static size_t limit(const string& m){
    return size_t(m=="large"?4020:m=="small"?2800:m=="mrx"?1900:m=="bandit"?2200:3700)<<20;
}
static void accelerator(OrtSessionOptions* opts,const string& mode){
#ifdef _WIN32
    auto driver=LoadLibraryExW(L"nvcuda.dll",nullptr,LOAD_LIBRARY_SEARCH_SYSTEM32);
    if(!driver)throw runtime_error("driver");
    auto init=(int(__stdcall*)(unsigned))GetProcAddress(driver,"cuInit");
    auto retain=(int(__stdcall*)(void**,int))GetProcAddress(driver,"cuDevicePrimaryCtxRetain");
    auto current=(int(__stdcall*)(void*))GetProcAddress(driver,"cuCtxSetCurrent");
    auto mem=(int(__stdcall*)(size_t*,size_t*))GetProcAddress(driver,"cuMemGetInfo_v2");
    void* ctx=nullptr; size_t freeBytes=0,total=0;
    if(!init||!retain||!current||!mem||init(0)||retain(&ctx,0)||current(ctx)||mem(&freeBytes,&total)||freeBytes<limit(mode)+(128ULL<<20))
        throw runtime_error("device");
    OrtCUDAProviderOptionsV2* cu=nullptr;
    check(api->CreateCUDAProviderOptions(&cu));
    const string bytes=to_string(limit(mode));
    const char* names[]={"device_id","use_tf32","arena_extend_strategy","gpu_mem_limit"};
    const char* values[]={"0","0","kNextPowerOfTwo",bytes.c_str()};
    check(api->UpdateCUDAProviderOptions(cu,names,values,4));
    auto status=api->SessionOptionsAppendExecutionProvider_CUDA_V2(opts,cu);
    api->ReleaseCUDAProviderOptions(cu);
    check(status);
#elif defined(__APPLE__) && defined(__aarch64__)
    auto metal=dlopen("/System/Library/Frameworks/Metal.framework/Metal",RTLD_NOW);
    auto device=metal?(void*(*)())dlsym(metal,"MTLCreateSystemDefaultDevice"):nullptr;
    if(!device||!device())throw runtime_error("device");
    const char* names[]={"ModelFormat","MLComputeUnits","RequireStaticInputShapes"};
    const char* values[]={"MLProgram","CPUAndGPU","0"};
    check(api->SessionOptionsAppendExecutionProvider(opts,"CoreML",names,values,3));
#else
    throw runtime_error("device");
#endif
}
struct Input {const char* name; Vec* data; Shape shape;};
struct Session{
    OrtEnv* env=nullptr; OrtSessionOptions* opts=nullptr;
    OrtSession* model=nullptr; OrtMemoryInfo* info=nullptr;
    Session(const string& mode,bool gpu){
        check(api->CreateEnv(ORT_LOGGING_LEVEL_ERROR,"sound",&env));
        check(api->CreateSessionOptions(&opts));
        check(api->SetIntraOpNumThreads(opts,6));
        check(api->SetInterOpNumThreads(opts,1));
        check(api->SetSessionGraphOptimizationLevel(opts,ORT_ENABLE_ALL));
        check(api->DisableCpuMemArena(opts));check(api->DisableMemPattern(opts));
        check(api->AddSessionConfigEntry(opts,"session.intra_op.allow_spinning","0"));
        if(gpu)accelerator(opts,mode);
    }
    void open(const fs::path& file){
        check(api->CreateSession(env,file.c_str(),opts,&model));
        check(api->CreateCpuMemoryInfo(OrtArenaAllocator,OrtMemTypeDefault,&info));
    }
    ~Session(){
        if(info)api->ReleaseMemoryInfo(info);
        if(model)api->ReleaseSession(model);
        api->ReleaseSessionOptions(opts);api->ReleaseEnv(env);
    }
    vector<Vec> run(const vector<Input>& in,const vector<const char*>& names,const vector<size_t>& sizes){
        vector<const char*> keys;
        vector<const OrtValue*> xs;
        vector<OrtValue*> ys(names.size(),nullptr);
        for(const auto& item:in){
            OrtValue* x=nullptr;
            check(api->CreateTensorWithDataAsOrtValue(info,item.data->data(),item.data->size()*sizeof(float),
                  item.shape.data(),item.shape.size(),ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT,&x));
            xs.push_back(x);keys.push_back(item.name);
        }
        check(api->Run(model,nullptr,keys.data(),xs.data(),xs.size(),names.data(),names.size(),ys.data()));
        for(auto x:xs)api->ReleaseValue(const_cast<OrtValue*>(x));
        vector<Vec> result;
        for(size_t j=0;j<ys.size();j++){
            OrtTensorTypeAndShapeInfo* meta=nullptr; size_t count=0;
            check(api->GetTensorTypeAndShape(ys[j],&meta));
            check(api->GetTensorShapeElementCount(meta,&count));
            api->ReleaseTensorTypeAndShapeInfo(meta);
            if(count!=sizes[j])throw runtime_error("shape");
            void* ptr=nullptr;check(api->GetTensorMutableData(ys[j],&ptr));
            auto data=static_cast<float*>(ptr);
            result.emplace_back(data,data+count);api->ReleaseValue(ys[j]);
        }
        return result;
    }
};

// Complex FFT with precomputed twiddles. Match the training graph's window and reflection convention.
struct STFT{
    int n,hop,F,T,length;float scale;
    Vec w,den; Spec rot; vector<int> rev;
    STFT(int n,int hop,int length,bool hann,bool normalize):n(n),hop(hop),F(n/2+1),T(length/hop+1),
        length(length),scale(normalize?1.f/sqrtf(n):1.f),w(n,1),den(length),rot(n/2),rev(n){
        for(int i=0;i<n;i++){
            if(hann)w[i]=float(.5-.5*cos(2*pi*i/n));
            if(i<n/2)rot[i]=Z(float(cos(-2*pi*i/n)),float(sin(-2*pi*i/n)));
            if(i)rev[i]=(rev[i>>1]>>1)|((i&1)?n/2:0);
        }
        for(int t=0;t<T;t++)for(int j=0;j<n;j++){
            int k=t*hop+j-n/2;if(k>=0&&k<length)den[k]+=w[j]*w[j];
        }
    }
    void fft(Spec& a,bool inv)const{
        for(int j=0;j<n;j++)if(rev[j]>j)swap(a[j],a[rev[j]]);
        for(int len=2;len<=n;len*=2){
            int d=len/2;
            for(int i=0;i<n;i+=len)for(int j=0;j<d;j++){
                Z r=rot[j*(n/len)];
                Z x=a[i+j],y=a[i+j+d]*(inv?conj(r):r);
                a[i+j]=x+y;a[i+j+d]=x-y;
            }
        }
    }
    Spec forward(const Vec& x,int ch)const{
        Spec out(F*T),a(n);
        for(int t=0;t<T;t++){
            for(int j=0;j<n;j++){
                int k=abs(t*hop+j-n/2);if(k>=length)k=2*length-2-k;
                a[j]=float(2*k+ch<int(x.size())?x[2*k+ch]*w[j]:0);
            }
            fft(a,false);
            for(int f=0;f<F;f++)out[f*T+t]=a[f]*scale;
        }
        return out;
    }
    void inverse(const Spec& z,Vec& y,int ch)const{
        Spec a(n);
        for(int t=0;t<T;t++){
            for(int f=0;f<F;f++)a[f]=z[f*T+t];
            for(int f=1;f<n/2;f++)a[n-f]=conj(a[f]);
            fft(a,true);
            for(int j=0;j<n;j++){
                int k=t*hop+j-n/2;
                if(k>=0&&k<length&&2*k+ch<int(y.size()))
                    y[2*k+ch]+=a[j].real()*w[j]/(scale*n*den[k]);
            }
        }
    }
};
static Vec music(Session& net,const Vec& x,bool sc){
    STFT ft(sc?4096:2048,sc?1024:441,sc?486400:352800,!sc,sc);
    int M=ft.F*ft.T;
    Vec feed(4*M),y(x.size());
    for(int c=0;c<2;c++){
        auto z=ft.forward(x,c);
        for(int i=0;i<M;i++){feed[2*c*M+i]=z[i].real();feed[(2*c+1)*M+i]=z[i].imag();}
    }
    auto out=net.run({{"mix_spec",&feed,{1,4,ft.F,ft.T}}},{"stems_spec"},{size_t((sc?16:4)*M)});
    for(int c=0;c<2;c++){
        Spec z(M);
        const float* p=out[0].data()+((sc?12:0)+2*c)*M;
        for(int i=0;i<M;i++)z[i]=Z(p[i],p[M+i]);
        ft.inverse(z,y,c);
    }
    return y;
}
static Vec dialogue(Session& net,const Vec& x){
    STFT ft(2048,512,384000,true,true);
    int M=ft.F*ft.T;
    Vec feed(2*M),y(x.size());
    for(int c=0;c<2;c++){
        auto z=ft.forward(x,c);
        for(int i=0;i<M;i++){feed[2*i]=z[i].real();feed[2*i+1]=z[i].imag();}
        auto masks=net.run({{"spec",&feed,{1,ft.F,ft.T,2}}},{"masks"},{size_t(6*M)});
        for(int i=0;i<M;i++)z[i]*=Z(masks[0][2*i],masks[0][2*i+1]);
        ft.inverse(z,y,c);
    }
    return y;
}
// K-weighting, then absolute and relative gating over 400 ms windows (BS.1770).
static float speech_gain(const Vec& x){
    constexpr int stride=4410;
    vector<double> energy(x.size()/2/stride);
    for(int ch=0;ch<2;ch++){
        double u=0,v=0,w=0,z=0;
        for(size_t i=0;i<energy.size()*stride;i++){
            double a=x[2*i+ch],b=a*1.53090959464+u;
            u=-2.6511690324*a+1.66375011024*b+v;v=1.16916685848*a-.71265753096*b;
            double c=b*.99460780944+w;
            w=-1.98921561888*b+1.98920104169*c+z;z=.99460780944*b-.98923019607*c;
            energy[i/stride]+=c*c/stride;
        }
    }
    auto mean=[&](double gate){
        double sum=0;int count=0;
        for(size_t i=3;i<energy.size();i++){
            double e=(energy[i]+energy[i-1]+energy[i-2]+energy[i-3])/4;
            if(e>gate){sum+=e;count++;}
        }
        return count?sum/count:0.;
    };
    double gate=pow(10.,(-70+.691)/10);
    double e=mean(max(gate,.1*mean(gate)));
    return e>0?float(sqrt(pow(10.,(-27+.691)/10)/e)):1.f;
}
static Vec speech(Session& net,Vec x){
    float gain=speech_gain(x);for(auto& v:x)v*=gain;
    int L=int(x.size()/2);
    STFT fts[]={{1024,256,L,true,true},{2048,256,L,true,true},{8192,256,L,true,true}};
    Vec feed[3],y(x.size());Spec spectra[3][2];
    vector<Input> inputs;vector<size_t> sizes;
    const char* keys[]={"mag_1024","mag_2048","mag_8192"};
    for(int i=0;i<3;i++){
        auto& ft=fts[i];
        for(int c=0;c<2;c++){
            spectra[i][c]=ft.forward(x,c);
            for(auto a:spectra[i][c])feed[i].push_back(abs(a));
        }
        inputs.push_back({keys[i],&feed[i],{2,ft.F,ft.T}});
        sizes.push_back(feed[i].size()*3);
    }
    auto masks=net.run(inputs,{"mask_1024","mask_2048","mask_8192"},sizes);
    for(int i=0;i<3;i++)for(int c=0;c<2;c++){
        auto& z=spectra[i][c];
        for(size_t j=0;j<z.size();j++)z[j]*=masks[i][(c*3+1)*z.size()+j]/gain;
        fts[i].inverse(z,y,c);
    }
    return y;
}


static void process(Session& net,const string& mode){
    ifstream in("input.raw",ios::binary);
    ofstream out("voice.raw",ios::binary),peaks("peaks.raw",ios::binary);
    in.exceptions(ios::badbit|ios::failbit);
    out.exceptions(ios::badbit|ios::failbit);peaks.exceptions(ios::badbit|ios::failbit);
    in.seekg(0,ios::end);
    auto bytes=int64_t(in.tellg());int64_t N=bytes/8;
    if(N<1||bytes%8)throw runtime_error("input");
    bool sc=mode=="small"||mode=="large";
    int L=sc?485100:mode=="bandit"?384000:352800;
    int hop=L/2,fade=L/10,pad=N>L?hop:0;
    int64_t total=N+2*pad,windows=1+max<int64_t>(0,total-L+hop-1)/hop;
    double mean=0,stdev=1;
    auto read=[&](int64_t first,int count,Vec& x){
        in.seekg(first*8);
        in.read(reinterpret_cast<char*>(x.data()),count*8);
    };
    Vec source(2*L);
    if(sc){
        double sum=0,sq=0;
        for(int64_t start=0;start<N;start+=L){
            int count=int(min<int64_t>(N-start,L));read(start,count,source);
            for(int j=0;j<count;j++){
                double mid=(double(source[2*j])+source[2*j+1])*.5;
                sum+=mid;sq+=mid*mid;
            }
        }
        mean=sum/N;
        stdev=sqrt(max(0.,(sq-sum*mean)/max<int64_t>(N-1,1)));
        if(stdev<1e-7){mean=0;stdev=1;}
    }
    Vec prev(2*L),weights(L),block(2*L),rendered(2*L);
    int peakN=0;float pv=0,pm=0;int64_t written=0;
    auto finishPeak=[&](){
        float pair[2]={pv,pm};
        peaks.write(reinterpret_cast<char*>(pair),8);
        pv=pm=0;peakN=0;
    };
    for(int64_t k=0;k<windows;k++){
        int64_t start=k*hop-pad;
        bool last=k+1==windows;
        int valid=int(min<int64_t>(L,N+pad-start));
        // Reflect at song edges, then finish the last partial segment in the model's convention.
        auto index=[&](int i){
            int64_t t=abs(start+i);
            return t<N?t:2*N-2-t;
        };
        int64_t lo=max<int64_t>(0,min({max<int64_t>(0,start),index(0),index(valid-1)}));
        int64_t hi=min<int64_t>(N,max({start+valid,index(0)+1,index(valid-1)+1}));
        if(hi<=lo||hi-lo>L)throw runtime_error("range");
        read(lo,int(hi-lo),source);
        float maxAbs=0;
        for(int i=0;i<L;i++)for(int c=0;c<2;c++){
            float v=0;
            if(i<valid){
                auto p=index(i);
                if(p<lo||p>=hi)throw runtime_error("edge");
                v=source[2*(p-lo)+c];
                if(!isfinite(v))throw runtime_error("input");
                maxAbs=max(maxAbs,abs(v));v=float((v-mean)/stdev);
            }else if(valid>L/2&&mode!="bandit"&&mode!="mrx")v=block[2*(2*valid-2-i)+c];
            block[2*i+c]=v;
        }
        Vec y;
        if(maxAbs<1e-8)y.assign(2*L,0);
        else if(mode=="bandit")y=dialogue(net,block);
        else if(mode=="mrx")y=speech(net,Vec(block.begin(),block.begin()+2*max(valid,22050)));
        else y=music(net,block,sc);
        for(int i=0;i<valid;i++){
            float w=1;
            if(k&&i<fade)w=float(i)/(fade-1);
            if(!last&&i>=L-fade)w=float(L-1-i)/(fade-1);
            weights[i]+=w;
            for(int c=0;c<2;c++)prev[2*i+c]+=float(y[2*i+c]*stdev)*w;
        }
        int count=0;
        for(int i=0;i<(last?valid:hop);i++){
            int64_t p=start+i;
            if(p<0||p>=N)continue;
            if(p!=written||weights[i]<=0)throw runtime_error("gap");
            for(int c=0;c<2;c++){
                float v=prev[2*i+c]/weights[i];
                if(!isfinite(v))throw runtime_error("nonfinite");
                rendered[count++]=v;pv=max(pv,abs(v));pm=max(pm,abs(source[2*(p-lo)+c]-v));
            }
            if(++peakN==1024)finishPeak();
            written++;
        }
        out.write(reinterpret_cast<char*>(rendered.data()),count*4);
        if(!last){
            copy(prev.begin()+L,prev.end(),prev.begin());fill(prev.begin()+L,prev.end(),0);
            copy(weights.begin()+hop,weights.end(),weights.begin());fill(weights.begin()+hop,weights.end(),0);
        }
        cout<<"step "<<(k+1)<<" "<<windows<<endl;
    }
    if(written!=N)throw runtime_error("length");
    if(peakN)finishPeak();
    out.close();peaks.close();
}
int main(int argc,char** argv){
    try{
        vector<fs::path> args;
#ifdef _WIN32
        int n=0;auto command=CommandLineToArgvW(GetCommandLineW(),&n);
        for(int i=0;i<n;i++)args.emplace_back(command[i]);LocalFree(command);
#else
        for(int i=0;i<argc;i++)args.emplace_back(argv[i]);
#endif
        if(args.size()<4)return 2;
        runtime(args[1]);
        string mode=args[2].string();
        if(mode!="small"&&mode!="large"&&mode!="kim"&&mode!="mrx"&&mode!="bandit")return 2;
        bool gpu=args[3]!="cpu";
        Session net(mode,gpu);
        if(args[3]=="probe"){cout<<"accelerated"<<endl;return 0;}
        if(args.size()!=5)return 2;
        net.open(args[4]);
        cout<<"ready"<<endl;
        process(net,mode);
        return 0;
    } catch(const ios_base::failure&){cerr<<"storage"<<endl;return 4;}
      catch(const exception& e){cerr<<e.what()<<endl;return 3;}
}
